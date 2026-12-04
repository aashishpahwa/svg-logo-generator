"""Raster preprocessing that runs before vtracer.

Ported from server/python_backend.py. Every step here is optional and
degrades gracefully, so the service still runs on a CPU-only box with no
model files present.
"""

import os
from collections import Counter

import cv2
import numpy as np
from PIL import Image

_onnx_session = None
_onnx_load_attempted = False


def estimate_color_count(img_array: np.ndarray) -> int:
    """Rough distinct-color count at 5-bit precision on a 128x128 thumbnail."""
    try:
        small = cv2.resize(img_array, (128, 128), interpolation=cv2.INTER_AREA)
        quant = (small // 32).astype(np.uint8)
        packed = (
            (quant[:, :, 0].astype(np.int32) << 16)
            | (quant[:, :, 1].astype(np.int32) << 8)
            | quant[:, :, 2].astype(np.int32)
        )
        return int(len(np.unique(packed)))
    except Exception:
        return 0


# Fitting k-means on every pixel of a large image costs seconds. Fitting on
# a random sample and then assigning all pixels to the resulting centers is
# visually identical and roughly an order of magnitude faster.
POSTERIZE_SAMPLE_PIXELS = 200_000


def color_complexity(img_array: np.ndarray) -> int:
    """Unique full-precision colors on a 256px nearest-neighbor sample.

    Flat digital art measures in the tens to low hundreds; JPEG compression,
    AI-generation grain, or photographic content measures in the thousands.
    Used to decide whether denoising is worth running.
    """
    try:
        h, w = img_array.shape[:2]
        sample = img_array
        if max(h, w) > 256:
            scale = 256 / max(h, w)
            sample = cv2.resize(
                img_array, (int(w * scale), int(h * scale)),
                interpolation=cv2.INTER_NEAREST,
            )
        packed = (
            (sample[:, :, 0].astype(np.int32) << 16)
            | (sample[:, :, 1].astype(np.int32) << 8)
            | sample[:, :, 2].astype(np.int32)
        )
        return int(len(np.unique(packed)))
    except Exception:
        return 0


NOISE_COMPLEXITY_TRIGGER = 1000


def denoise(img_array: np.ndarray, passes: int = 2) -> np.ndarray:
    """Edge-preserving bilateral filter.

    Absorbs JPEG ringing, AI-generation grain, and anti-aliasing halos into
    their parent colors while keeping edges hard. Without this, vtracer
    fragments noisy shapes into sub-threshold patches and filter_speckle
    then deletes them wholesale — the classic "traced text is missing
    letters" failure.
    """
    out = img_array
    for _ in range(max(1, passes)):
        out = cv2.bilateralFilter(out, 9, 60, 9)
    return out


def posterize(img_array: np.ndarray, n_colors: int = 24) -> np.ndarray:
    """Flatten gradients with k-means so vtracer emits flat color layers."""
    h, w = img_array.shape[:2]
    pixels = img_array.reshape(-1, 3).astype(np.float32)
    n_colors = max(2, min(int(n_colors), 256))
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)
    # Seed OpenCV's RNG so re-tracing the same artwork yields the same SVG.
    cv2.setRNGSeed(0)

    if pixels.shape[0] > POSTERIZE_SAMPLE_PIXELS:
        rng = np.random.default_rng(0)  # fixed seed keeps output reproducible
        sample = pixels[rng.choice(pixels.shape[0], POSTERIZE_SAMPLE_PIXELS, replace=False)]
        _, _, centers = cv2.kmeans(
            sample, n_colors, None, criteria, 3, cv2.KMEANS_RANDOM_CENTERS
        )
        # Assign every pixel to its nearest center. Expanding the squared
        # distance to |c|^2 - 2*x.c lets BLAS do the work as one matmul,
        # which is far faster than broadcasting an (N, K, 3) difference.
        center_sq = np.sum(centers**2, axis=1)
        labels = np.empty(pixels.shape[0], dtype=np.int32)
        for start in range(0, pixels.shape[0], 1_000_000):
            chunk = pixels[start : start + 1_000_000]
            scores = center_sq[None, :] - 2.0 * (chunk @ centers.T)
            labels[start : start + 1_000_000] = np.argmin(scores, axis=1)
    else:
        _, labels, centers = cv2.kmeans(
            pixels, n_colors, None, criteria, 3, cv2.KMEANS_RANDOM_CENTERS
        )
        labels = labels.flatten()

    return centers.astype(np.uint8)[labels].reshape(h, w, 3)


def is_effectively_black_and_white(img_array: np.ndarray) -> bool:
    """True when the image is near-monochrome with few midtones.

    Line art and silhouettes trace far better in vtracer's binary mode; this
    is what the `auto` color mode keys off.
    """
    try:
        h, w = img_array.shape[:2]
        if h > 100 or w > 100:
            scale = min(100 / h, 100 / w)
            small = cv2.resize(
                img_array, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA
            )
        else:
            small = img_array

        if small.ndim == 3 and small.shape[2] == 4:
            alpha = small[:, :, 3]
            rgb = small[:, :, :3]
            if np.mean(alpha) < 5:
                return False
            valid_mask = alpha > 10
            if not np.any(valid_mask):
                return False
            color_std = np.std(rgb, axis=2)
            if np.mean(color_std[valid_mask] > 10) > 0.01:
                return False
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)[valid_mask]
        else:
            color_std = np.std(small, axis=2)
            if np.mean(color_std > 10) > 0.01:
                return False
            gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY) if small.ndim == 3 else small

        dark = np.mean(gray < 50)
        light = np.mean(gray > 205)
        return (1.0 - dark - light) < 0.15
    except Exception:
        return False


def rgb_to_hex(rgb) -> str:
    if len(rgb) >= 3:
        return "#{:02x}{:02x}{:02x}".format(int(rgb[0]), int(rgb[1]), int(rgb[2]))
    return "#ffffff"


def is_light_color(color_str: str, threshold: int = 200) -> bool:
    try:
        if color_str.startswith("#"):
            hex_color = color_str.lstrip("#")
            if len(hex_color) == 3:
                hex_color = "".join(c * 2 for c in hex_color)
            r, g, b = (int(hex_color[i : i + 2], 16) for i in (0, 2, 4))
            return (r + g + b) / 3 > threshold
    except Exception:
        pass
    return False


def detect_background_color(img_array: np.ndarray) -> str:
    """Majority vote across the four corner pixels, falling back to white."""
    corners = [
        img_array[0, 0],
        img_array[0, -1],
        img_array[-1, 0],
        img_array[-1, -1],
    ]
    hexes = [rgb_to_hex(c) for c in corners]
    candidate, count = Counter(hexes).most_common(1)[0]
    if is_light_color(candidate, threshold=240) or count >= 2:
        return candidate
    return "#ffffff"


def background_coverage(img_array: np.ndarray, bg_hex: str, tolerance: float = 40.0) -> float:
    """Fraction of pixels within `tolerance` (RGB distance) of a color.

    Used to decide whether an image has a genuine flat background: if the
    corner-voted color covers a big share of the image, plain color-based
    removal is lossless and strictly better than salient-object AI models,
    which are built for photos with a subject and will happily delete parts
    of abstract flat art.
    """
    try:
        h, w = img_array.shape[:2]
        sample = img_array
        if max(h, w) > 128:
            scale = 128 / max(h, w)
            sample = cv2.resize(
                img_array, (int(w * scale), int(h * scale)),
                interpolation=cv2.INTER_NEAREST,
            )
        hex_color = bg_hex.lstrip("#")
        rgb = np.array(
            [int(hex_color[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float32
        )
        dist = np.linalg.norm(sample.astype(np.float32) - rgb, axis=2)
        return float((dist < tolerance).mean())
    except Exception:
        return 0.0


def flatten_alpha(img: Image.Image, background: str = "#ffffff") -> Image.Image:
    """Composite RGBA onto a solid color.

    vtracer treats transparency as a color layer, which produces a large
    background path. Flattening first, then dropping that color by hex in
    the SVG stage, gives a much cleaner cut-out.
    """
    if img.mode not in ("RGBA", "LA", "P"):
        return img.convert("RGB")
    img = img.convert("RGBA")
    hex_color = background.lstrip("#")
    if len(hex_color) == 3:
        hex_color = "".join(c * 2 for c in hex_color)
    rgb = tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4))
    canvas = Image.new("RGB", img.size, rgb)
    canvas.paste(img, mask=img.split()[-1])
    return canvas


def has_alpha(img: Image.Image) -> bool:
    return img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)


def upscale_lanczos(img_array: np.ndarray, scale: float) -> np.ndarray:
    """Resize up by `scale` with Lanczos (sharp edges, no AI hallucination)."""
    h, w = img_array.shape[:2]
    return cv2.resize(
        img_array, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_LANCZOS4
    )


def limit_size(img_array: np.ndarray, max_size: int) -> np.ndarray:
    """Downscale so the longest edge is at most `max_size` (0 disables)."""
    if not max_size:
        return img_array
    h, w = img_array.shape[:2]
    longest = max(h, w)
    if longest <= max_size:
        return img_array
    scale = max_size / longest
    return cv2.resize(
        img_array, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA
    )


# --- Optional ONNX upscale -------------------------------------------------
# Only used when an ONNX model is present and onnxruntime is installed.
# Images generated in ComfyUI are usually already large enough that this is
# skipped entirely.

def _model_path() -> str:
    override = os.environ.get("SVG_API_UPSCALE_MODEL")
    if override:
        return override
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(here, "..", "models", "anime.onnx"),
        # the Vector-Vision repo root ships this model; when svg-api lives
        # inside that repo, use it without any copying
        os.path.join(here, "..", "..", "models", "anime.onnx"),
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return candidates[0]


def upscale_available() -> bool:
    try:
        import onnxruntime  # noqa: F401
    except ImportError:
        return False
    return os.path.exists(_model_path())


def _load_onnx():
    global _onnx_session, _onnx_load_attempted
    if _onnx_session is not None or _onnx_load_attempted:
        return _onnx_session
    _onnx_load_attempted = True
    try:
        import onnxruntime

        path = _model_path()
        if not os.path.exists(path):
            print(f"[upscale] no model at {path}, upscaling disabled")
            return None
        providers = [
            p
            for p in ("CUDAExecutionProvider", "DmlExecutionProvider", "CPUExecutionProvider")
            if p in onnxruntime.get_available_providers()
        ]
        print(f"[upscale] loading {path} with {providers}")
        _onnx_session = onnxruntime.InferenceSession(path, providers=providers)
    except Exception as e:
        print(f"[upscale] failed to load model: {e}")
        _onnx_session = None
    return _onnx_session


def _run_onnx(img_array: np.ndarray) -> np.ndarray:
    session = _load_onnx()
    if session is None:
        return img_array
    try:
        x = img_array.astype(np.float32) / 255.0
        x = np.expand_dims(np.transpose(x, (2, 0, 1)), axis=0)
        out = session.run(
            [session.get_outputs()[0].name], {session.get_inputs()[0].name: x}
        )[0]
        out = np.transpose(np.squeeze(out, axis=0), (1, 2, 0))
        return np.clip(out * 255.0, 0, 255).astype(np.uint8)
    except Exception as e:
        print(f"[upscale] inference failed: {e}")
        return img_array


def upscale(img_array: np.ndarray, tile_size: int = 512, overlap: int = 32) -> np.ndarray:
    """Tiled 2x upscale. Returns the input unchanged if no model is available."""
    if _load_onnx() is None:
        return img_array

    h, w = img_array.shape[:2]
    if h <= tile_size and w <= tile_size:
        return _run_onnx(img_array)

    probe = _run_onnx(img_array[:8, :8])
    scale = max(1, probe.shape[0] // 8)
    out = np.zeros((h * scale, w * scale, img_array.shape[2]), dtype=np.uint8)

    for y in range(0, h, tile_size - overlap):
        for x in range(0, w, tile_size - overlap):
            y2, x2 = min(y + tile_size, h), min(x + tile_size, w)
            tile = _run_onnx(img_array[y:y2, x:x2])
            out[y * scale : y2 * scale, x * scale : x2 * scale] = tile[
                : (y2 - y) * scale, : (x2 - x) * scale
            ]
    return out
