"""Optional GPU features: object-wise tracing (SAM 3, with SAM 2 as the
fallback) and AI background removal.

Every import here is lazy and guarded. On a CPU-only install with none of
these packages present, the service still starts and the `low`/`medium`
detail levels work normally.
"""

import os
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from . import vectorize as vt

_sam2_generator = None
_sam3_processor = None
# remembered so a gated or broken install isn't retried on every request
_sam3_load_error = None
_sam3_lock = threading.Lock()
_bg_model = None
_rembg_session = None


def _torch():
    import torch

    return torch


def sam2_available() -> bool:
    try:
        import torch  # noqa: F401
        import sam2  # noqa: F401
    except ImportError:
        return False
    return True


def sam3_available() -> bool:
    """True when sam3 imports and its weights have not already failed to load."""
    if _sam3_load_error is not None:
        return False
    try:
        import torch  # noqa: F401
        import sam3  # noqa: F401
    except ImportError:
        return False
    return True


def object_tracing_available() -> bool:
    return sam3_available() or sam2_available()


def rembg_available() -> bool:
    try:
        import rembg  # noqa: F401
    except ImportError:
        return False
    return True


def rmbg_available() -> bool:
    """True when the BiRefNet background remover can be imported.

    The name predates the switch from RMBG-2.0; callers still use it.
    """
    try:
        import torch  # noqa: F401
        import transformers  # noqa: F401
    except ImportError:
        return False
    return True


def _models_dir() -> str:
    d = os.environ.get(
        "SVG_API_MODELS_DIR",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models"),
    )
    os.makedirs(d, exist_ok=True)
    return d


# --- SAM 3 -----------------------------------------------------------------

# SAM 3 has no automatic mask generator, so it is prompted with concepts.
# On the 14 sample logos these prompts covered 95% of the foreground on
# average (worst 87%), against 71% (worst 4%) for SAM 2's auto generator.
SAM3_PROMPTS = ("logo", "text", "letter", "icon", "shape")
# SAM 3 scores are detection confidences, not predicted IoU
SAM3_MIN_SCORE = 0.5
SAM3_REPO = "facebook/sam3"  # gated: the server needs HF_TOKEN with access


def _sam3_bpe_path():
    """The tokenizer vocab shipped inside the sam3 package (None = let sam3 find it)."""
    import sam3

    path = os.path.join(os.path.dirname(sam3.__file__), "assets", "bpe_simple_vocab_16e6.txt.gz")
    return path if os.path.exists(path) else None


def _load_sam3():
    global _sam3_processor, _sam3_load_error
    if _sam3_processor is not None:
        return _sam3_processor
    if _sam3_load_error is not None:
        raise RuntimeError(_sam3_load_error)

    try:
        from huggingface_hub import hf_hub_download
        from sam3.model.sam3_image_processor import Sam3Processor
        from sam3.model_builder import build_sam3_image_model

        torch = _torch()
        device = "cuda" if torch.cuda.is_available() else "cpu"
        # A checkpoint already on disk needs no Hugging Face token. deploy.sh
        # replaces the project folder on every deploy, so production keeps
        # it outside: SVG_API_SAM3_CHECKPOINT or SVG_API_MODELS_DIR in .env.
        checkpoint = os.environ.get("SVG_API_SAM3_CHECKPOINT") or os.path.join(
            _models_dir(), "sam3.pt"
        )
        if not os.path.isfile(checkpoint):
            checkpoint = hf_hub_download(
                repo_id=SAM3_REPO, filename="sam3.pt", local_dir=_models_dir()
            )
        print(f"[sam3] loading on {device}")
        model = build_sam3_image_model(
            bpe_path=_sam3_bpe_path(),
            device=device,
            checkpoint_path=checkpoint,
            load_from_HF=False,
        )
        _sam3_processor = Sam3Processor(model, device=device)
    except Exception as e:
        _sam3_load_error = f"{type(e).__name__}: {e}"
        print(f"[sam3] unavailable: {_sam3_load_error}")
        raise
    print("[sam3] ready")
    return _sam3_processor


def _sam3_masks(img_rgb: np.ndarray):
    processor = _load_sam3()
    # the processor drops detections under its own threshold (0.5 default)
    processor.confidence_threshold = SAM3_MIN_SCORE
    torch = _torch()
    cuda = torch.cuda.is_available()
    masks = []
    counts = {}
    # one image at a time: requests share one model on one GPU
    with _sam3_lock, torch.inference_mode(), torch.autocast(
        "cuda",
        # fp16, not bf16: production's RTX 2080 Ti (Turing) has no bf16
        dtype=torch.float16,
        enabled=cuda,
    ):
        state = processor.set_image(Image.fromarray(img_rgb))
        for prompt in SAM3_PROMPTS:
            out = processor.set_text_prompt(state=state, prompt=prompt)
            kept = 0
            for seg, score in zip(out["masks"], out["scores"]):
                score = float(score)
                if score < SAM3_MIN_SCORE:
                    continue
                seg = seg.squeeze().cpu().numpy().astype(bool)
                masks.append({"segmentation": seg, "area": int(seg.sum()), "score": score})
                kept += 1
            counts[prompt] = kept
        del state
    if cuda:
        torch.cuda.empty_cache()
    print(f"[sam3] masks per prompt (score >= {SAM3_MIN_SCORE}): {counts}")
    return masks


# --- SAM 2 (fallback) -------------------------------------------------------

def _load_sam2():
    global _sam2_generator
    if _sam2_generator is not None:
        return _sam2_generator

    from huggingface_hub import hf_hub_download
    from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
    from sam2.build_sam import build_sam2

    torch = _torch()
    checkpoint = hf_hub_download(
        repo_id="facebook/sam2.1-hiera-small",
        filename="sam2.1_hiera_small.pt",
        local_dir=_models_dir(),
    )
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"[sam2] loading on {device}")
    model = build_sam2("configs/sam2.1/sam2.1_hiera_s.yaml", checkpoint, device=device)
    _sam2_generator = SAM2AutomaticMaskGenerator(
        model=model,
        points_per_side=16,
        pred_iou_thresh=0.86,
        stability_score_thresh=0.92,
        min_mask_region_area=500,
        output_mode="binary_mask",
    )
    print("[sam2] ready")
    return _sam2_generator


def _sam2_masks(img_rgb: np.ndarray):
    generator = _load_sam2()
    torch = _torch()
    masks = generator.generate(img_rgb)
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    print(f"[sam2] {len(masks)} raw masks")
    return [
        {"segmentation": m["segmentation"], "area": m["area"], "score": m["predicted_iou"]}
        for m in masks
        if m["predicted_iou"] >= 0.86
    ]


# --- shared: filter, trace each mask, merge ----------------------------------

def _extract_paths(svg: str):
    return re.findall(r"<path[^>]*/>", svg, re.DOTALL)


def _build_merged_svg(paths, width: int, height: int) -> str:
    return "\n".join(
        [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" '
            f'height="{height}" viewBox="0 0 {width} {height}">',
            *paths,
            "</svg>",
        ]
    )


def _trace_segment(img: Image.Image, mask, preset: dict, is_bw: bool):
    try:
        rgba = img.convert("RGBA")
        rgba.putalpha(Image.fromarray((mask * 255).astype(np.uint8)))
        svg = vt.run_vtracer(rgba, preset, is_bw=is_bw, hierarchical="cutout")
        return _extract_paths(svg)
    except Exception as e:
        print(f"[segment] mask skipped: {e}")
        return []


def _segmenter_order():
    """SAM 3 first, SAM 2 as fallback. SVG_API_SEGMENTER=sam2|sam3 forces one."""
    forced = os.environ.get("SVG_API_SEGMENTER", "auto").strip().lower()
    if forced in ("sam2", "sam3"):
        return [forced]
    return ["sam3", "sam2"]


def vectorize_object_wise(
    img: Image.Image,
    preset: dict,
    is_bw: bool,
    max_masks: int = 25,
    workers: int = 8,
    segment_img: Image.Image = None,
):
    """Segment the image, trace each mask in parallel, merge into one SVG.

    `img` is what gets traced. `segment_img` (same size) is what SAM 3 sees,
    so denoise/posterize can't push its scores under the cutoff. SAM 2 keeps
    segmenting `img`, as it always has, so the fallback behaves as before.
    A segmenter that finds no usable mask counts as failed: the next one is
    tried, and if none work this raises so the caller can trace single-pass.

    Returns (svg, segmenter, warnings) where segmenter is "sam3" or "sam2".
    """
    img_rgb = np.array(img.convert("RGB"))
    sam3_rgb = img_rgb
    if segment_img is not None:
        if segment_img.size != img.size:
            segment_img = segment_img.resize(img.size)
        sam3_rgb = np.array(segment_img.convert("RGB"))
    w, h = img.size
    min_area = max(200, w * h * 0.001)

    masks = None
    used = None
    problems = []
    for name in _segmenter_order():
        if name == "sam3" and not sam3_available():
            problems.append(f"sam3 unavailable ({_sam3_load_error or 'not installed'})")
            continue
        if name == "sam2" and not sam2_available():
            problems.append("sam2 not installed")
            continue
        try:
            print(f"[{name}] generating masks")
            found = _sam3_masks(sam3_rgb) if name == "sam3" else _sam2_masks(img_rgb)
        except Exception as e:
            problems.append(f"{name} failed ({e})")
            continue
        found = [m for m in found if m["area"] >= min_area]
        if not found:
            problems.append(f"{name} found no objects")
            continue
        masks, used = found, name
        break
    if used is None:
        raise RuntimeError("; ".join(problems) or "no segmenter installed")
    warnings = [f"{'; '.join(problems)}; used {used}"] if problems else []

    masks.sort(key=lambda m: m["area"], reverse=True)
    if max_masks and len(masks) > max_masks:
        print(f"[{used}] capping {len(masks)} masks at {max_masks} — detail may be dropped")
        masks = masks[:max_masks]
    print(f"[{used}] tracing {len(masks)} masks")

    all_paths = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [
            pool.submit(_trace_segment, img, m["segmentation"], preset, is_bw)
            for m in masks
        ]
        # collect in submission order (largest mask first), not completion
        # order — completion order made the z-stacking nondeterministic, so
        # small features could vanish under whichever big mask finished last
        for future in futures:
            all_paths.extend(future.result())

    print(f"[{used}] merged {len(all_paths)} paths")
    return _build_merged_svg(all_paths, w, h), used, warnings


def vectorize_with_sam2(
    img: Image.Image, preset: dict, is_bw: bool, max_masks: int = 25, workers: int = 8
) -> str:
    """Old name, kept for callers: now SAM 3 first, SAM 2 as fallback."""
    svg, _, _ = vectorize_object_wise(img, preset, is_bw, max_masks, workers)
    return svg


# --- AI background removal -------------------------------------------------

# BiRefNet (MIT licence). Replaced briaai/RMBG-2.0, whose CC BY-NC 4.0
# licence rules out use on a paid site without a deal with Bria.
BG_MODEL_ID = "ZhengPeng7/BiRefNet"
# Pinned because trust_remote_code runs the repo's Python: a new upstream
# commit should not change production code without a review here.
BG_MODEL_REVISION = "e2bf8e4460fc8fa32bba5ea4d94b3233d367b0e4"


def _load_bg_model():
    global _bg_model
    if _bg_model is not None:
        return _bg_model
    from transformers import AutoModelForImageSegmentation

    torch = _torch()
    cuda = torch.cuda.is_available()
    print(f"[bg-ai] loading {BG_MODEL_ID}")
    if cuda:
        torch.set_float32_matmul_precision("high")
    model = AutoModelForImageSegmentation.from_pretrained(
        BG_MODEL_ID, revision=BG_MODEL_REVISION, trust_remote_code=True
    )
    model.to("cuda" if cuda else "cpu")
    if cuda:
        # fp16, not bf16: production's RTX 2080 Ti (Turing) has no bf16
        model.half()
    model.eval()
    _bg_model = model
    print("[bg-ai] ready")
    return _bg_model


def remove_background_ai(img: Image.Image) -> Image.Image:
    """BiRefNet with a rembg/u2net fallback. Returns an RGBA image."""
    try:
        from torchvision import transforms

        torch = _torch()
        model = _load_bg_model()
        device = "cuda" if torch.cuda.is_available() else "cpu"
        transform = transforms.Compose(
            [
                transforms.Resize((1024, 1024)),
                transforms.ToTensor(),
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            ]
        )
        rgb = img.convert("RGB")
        dtype = next(model.parameters()).dtype
        tensor = transform(rgb).unsqueeze(0).to(device, dtype=dtype)
        with torch.no_grad():
            preds = model(tensor)[-1].sigmoid().float().cpu()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        mask = transforms.ToPILImage()(preds[0].squeeze()).resize(img.size)
        out = img.convert("RGBA")
        out.putalpha(mask)
        return out
    except Exception as e:
        print(f"[bg-ai] {BG_MODEL_ID} failed ({e}), falling back to rembg")

    global _rembg_session
    from rembg import new_session, remove

    if _rembg_session is None:
        try:
            _rembg_session = new_session(
                "u2net",
                providers=[
                    "CUDAExecutionProvider",
                    "DmlExecutionProvider",   # DirectML: AMD/Intel GPUs on Windows
                    "CPUExecutionProvider",
                ],
            )
        except Exception:
            _rembg_session = new_session("u2net")
    try:
        # alpha matting gives the cleanest edges but needs pymatting/numba
        return remove(
            img.convert("RGB"),
            session=_rembg_session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=10,
        )
    except Exception as e:
        print(f"[rembg] alpha matting unavailable ({e}), plain mask")
        return remove(img.convert("RGB"), session=_rembg_session)
