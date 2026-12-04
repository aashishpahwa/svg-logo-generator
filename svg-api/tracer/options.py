"""Framework-free request parsing shared by every HTTP front end.

Both the standalone FastAPI service (svg-api/app.py) and the production
Flask backend (server/python_backend.py) accept the same parameters; this
module is the single place that turns loosely-typed request values into a
TraceOptions and an image. It knows nothing about HTTP frameworks: errors
are raised as ImageError carrying a suggested status code.
"""

import base64
import binascii
import io
import os
import re
import urllib.request
from typing import Any

from PIL import Image

from . import preprocess, presets
from .pipeline import TraceOptions

MAX_UPLOAD_MB = float(os.environ.get("SVG_API_MAX_UPLOAD_MB", "50"))
FETCH_TIMEOUT = float(os.environ.get("SVG_API_FETCH_TIMEOUT", "60"))

_BOOL_TRUE = {"1", "true", "yes", "on", "y", "t"}
_BOOL_FALSE = {"0", "false", "no", "off", "n", "f"}

# The web app's request shape predates this engine and uses camelCase.
# Legacy tuning keys it still sends (filterSpeckle, pathPrecision, ...) are
# deliberately NOT aliased: their values were tuned for the old engine and
# would degrade the new one (a speckle of 15 deletes letter fragments).
ALIASES = {
    "detailLevel": "detail",
    "removeBackground": "remove_background",
    "colorMode": "color_mode",
    "cleanSlivers": "clean_slivers",
    "sliverManagement": "sliver_management",
    "useUpscale": "upscale",
    "maxVectorSize": "max_size",
    "bgTolerance": "bg_tolerance",
    "bgMethod": "bg_method",
    "paletteSize": "max_colors",
    "maxColors": "max_colors",
    "paletteTolerance": "palette_tolerance",
    "alphaThreshold": "alpha_threshold",
    "maxMasks": "max_masks",
}

IMAGE_KEYS = ("image", "imageData", "image_base64", "data", "image_url", "imageUrl")
BASE64_KEYS = ("image", "imageData", "image_base64", "data")


class ImageError(ValueError):
    """A request problem the caller should report as `status`."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# --- coercion ---------------------------------------------------------------

def as_bool(value: Any, default: bool) -> bool:
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in _BOOL_TRUE:
        return True
    if text in _BOOL_FALSE:
        return False
    return default


def as_int(value: Any, default: int) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def as_float(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def as_choice(value: Any, choices, default: str) -> str:
    if value is None:
        return default
    text = str(value).strip().lower()
    return text if text in choices else default


def normalize(raw: dict) -> dict:
    """Return a copy with camelCase aliases folded into snake_case keys.

    Explicit snake_case values win over their camelCase alias.
    """
    out = {}
    for key, value in raw.items():
        target = ALIASES.get(key, key)
        if target in out and target != key:
            continue
        out[target] = value
    return out


def build_options(raw: dict) -> TraceOptions:
    raw = normalize(raw)

    posterize_raw = raw.get("posterize", "auto")
    if isinstance(posterize_raw, str) and posterize_raw.strip().lower() in ("auto", "off"):
        posterize = posterize_raw.strip().lower()
    elif posterize_raw in (None, ""):
        posterize = "auto"
    else:
        posterize = max(2, min(as_int(posterize_raw, 24), 256))

    overrides = {}
    for key in (
        "filter_speckle", "color_precision", "layer_difference",
        "corner_threshold", "max_iterations", "splice_threshold", "path_precision",
    ):
        if raw.get(key) not in (None, ""):
            overrides[key] = as_int(raw[key], 0)
    if raw.get("length_threshold") not in (None, ""):
        overrides["length_threshold"] = as_float(raw["length_threshold"], 4.0)

    return TraceOptions(
        detail=as_choice(raw.get("detail"), presets.DETAIL_LEVELS, "medium"),
        engine=as_choice(raw.get("engine"), ("auto", "layered", "classic", "sam3", "sam2"), "auto"),
        color_mode=as_choice(raw.get("color_mode"), ("auto", "color", "binary"), "auto"),
        remove_background=as_bool(raw.get("remove_background"), True),
        bg_method=as_choice(raw.get("bg_method"), ("auto", "color", "ai", "none"), "auto"),
        bg_tolerance=as_float(raw.get("bg_tolerance"), 30.0),
        alpha_threshold=max(1, min(as_int(raw.get("alpha_threshold"), 128), 255)),
        denoise=as_choice(raw.get("denoise"), ("auto", "off", "low", "high"), "auto"),
        posterize=posterize,
        clean_slivers=as_bool(raw.get("clean_slivers"), True),
        sliver_management=as_choice(
            raw.get("sliver_management"), ("remove", "color", "merge"), "remove"
        ),
        max_colors=max(1, min(as_int(raw.get("max_colors"), 16), 256)),
        palette_tolerance=as_float(raw.get("palette_tolerance"), 12.0),
        max_size=max(0, as_int(raw.get("max_size"), 2560)),
        upscale=as_bool(raw.get("upscale"), False),
        max_masks=max(1, min(as_int(raw.get("max_masks"), 25), 200)),
        overrides=overrides,
    )


def output_format(raw: dict) -> str:
    return as_choice(raw.get("format"), ("json", "svg"), "json")


# --- image loading ---------------------------------------------------------

_DATA_URL_RE = re.compile(r"^data:[^;,]*(;base64)?,", re.IGNORECASE)


def decode_base64_image(value: str) -> bytes:
    payload = _DATA_URL_RE.sub("", value.strip())
    payload = re.sub(r"\s+", "", payload)
    padding = len(payload) % 4
    if padding:
        payload += "=" * (4 - padding)
    try:
        return base64.b64decode(payload, validate=False)
    except (binascii.Error, ValueError) as e:
        raise ImageError(f"Invalid base64 image data: {e}")


def fetch_url(url: str) -> bytes:
    if not url.lower().startswith(("http://", "https://")):
        raise ImageError("image_url must be http(s)")
    limit = int(MAX_UPLOAD_MB * 1024 * 1024)
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "vector-vision-tracer/1.0"})
        with urllib.request.urlopen(request, timeout=FETCH_TIMEOUT) as response:
            data = response.read(limit + 1)
    except ImageError:
        raise
    except Exception as e:
        raise ImageError(f"Could not fetch image_url: {e}")
    if len(data) > limit:
        raise ImageError(f"Image exceeds {MAX_UPLOAD_MB} MB", status=413)
    return data


def open_image(data: bytes) -> Image.Image:
    if not data:
        raise ImageError("Empty image payload")
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise ImageError(f"Image exceeds {MAX_UPLOAD_MB} MB", status=413)
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as e:
        raise ImageError(f"Unsupported or corrupt image: {e}")
    if preprocess.has_alpha(img):
        return img.convert("RGBA")
    return img.convert("RGB")


def image_from_payload(body: dict):
    """Resolve an image from a JSON-style dict.

    Accepts base64 / data URLs under any of BASE64_KEYS, or an http(s) URL
    under image_url / imageUrl. A data URL passed under imageUrl (the web
    app's habit) is handled too. Returns (image, source_label).
    """
    for key in BASE64_KEYS:
        value = body.get(key)
        if value:
            return open_image(decode_base64_image(str(value))), key
    url = body.get("image_url") or body.get("imageUrl")
    if url:
        url = str(url)
        if url.lstrip().lower().startswith("data:"):
            return open_image(decode_base64_image(url)), "imageUrl"
        return open_image(fetch_url(url)), url
    raise ImageError(
        "No image supplied: send base64 or a data URL under 'image', or an "
        "http(s) URL under 'image_url'."
    )
