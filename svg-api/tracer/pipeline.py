"""End-to-end raster -> SVG pipeline.

Mirrors the Vector-Vision production flow:
    load -> (upscale) -> background handling -> posterize -> trace
         -> background subtraction -> sliver cleanup -> palette
"""

import time
from dataclasses import dataclass, field, asdict

import numpy as np
from PIL import Image

from . import layered, preprocess, presets, segment, svgtools
from .cleanup import apply_smart_cleanup
from .vectorize import run_vtracer

# Candidate chroma keys used when compositing a transparent image. The one
# furthest from the artwork's own colors wins, so the key never collides
# with the design.
_KEY_CANDIDATES = ("#ff00ff", "#00ff00", "#0000ff", "#ff0000", "#00ffff", "#ffff00")

POSTERIZE_TRIGGER = 64
DEFAULT_POSTERIZE_COLORS = 24


@dataclass
class TraceOptions:
    detail: str = "medium"
    engine: str = "auto"              # auto | layered | classic | sam3 | sam2 (alias of sam3)
    color_mode: str = "auto"          # auto | color | binary
    remove_background: bool = True
    bg_method: str = "auto"           # auto | color | ai | none
    bg_tolerance: float = 30.0
    alpha_threshold: int = 128
    denoise: str = "auto"             # auto | off | low | high
    posterize: str | int = "auto"     # auto | off | <int colors>
    clean_slivers: bool = True
    sliver_management: str = "remove"  # remove | color | merge
    max_colors: int = 16
    palette_tolerance: float = 12.0
    max_size: int = 2560
    upscale: bool = False
    max_masks: int = 25
    overrides: dict = field(default_factory=dict)


def _pick_chroma_key(img_array: np.ndarray) -> str:
    """Choose the candidate key furthest from every color in the artwork."""
    try:
        small = np.asarray(
            Image.fromarray(img_array).resize((64, 64), Image.NEAREST), dtype=np.int16
        ).reshape(-1, 3)
        best, best_distance = _KEY_CANDIDATES[0], -1.0
        for candidate in _KEY_CANDIDATES:
            rgb = np.array(svgtools.hex_to_rgb(candidate), dtype=np.int16)
            distance = float(np.min(np.linalg.norm(small - rgb, axis=1)))
            if distance > best_distance:
                best, best_distance = candidate, distance
        return best
    except Exception:
        return _KEY_CANDIDATES[0]


def _composite_on_key(img: Image.Image, key: str, alpha_threshold: int) -> Image.Image:
    """Hard-threshold the alpha and composite onto the key color.

    Thresholding rather than blending avoids antialiased fringe pixels, which
    would otherwise trace as a halo of thin paths around the artwork.
    """
    rgba = img.convert("RGBA")
    alpha = rgba.split()[-1].point(lambda a: 255 if a >= alpha_threshold else 0)
    canvas = Image.new("RGB", rgba.size, svgtools.hex_to_rgb(key))
    canvas.paste(rgba.convert("RGB"), mask=alpha)
    return canvas


def trace(img: Image.Image, opts: TraceOptions) -> dict:
    started = time.perf_counter()
    timings: dict[str, float] = {}
    warnings: list[str] = []
    steps: list[str] = []

    def mark(name: str, since: float) -> float:
        now = time.perf_counter()
        timings[name] = round(now - since, 3)
        return now

    stage = started
    detail = opts.detail if opts.detail in presets.DETAIL_LEVELS else "medium"
    if detail != opts.detail:
        warnings.append(f"unknown detail '{opts.detail}', using 'medium'")
    preset = presets.resolve(detail, opts.overrides)

    source_size = img.size
    had_alpha = preprocess.has_alpha(img)

    # --- background strategy ---------------------------------------------
    bg_method = opts.bg_method
    if not opts.remove_background:
        bg_method = "none"
    elif bg_method == "auto":
        if had_alpha:
            bg_method = "alpha"
        else:
            # A confident flat background makes color removal lossless and
            # strictly better than AI: salient-object models are built for
            # photos with a subject and can delete parts of abstract flat
            # art. AI is the fallback for busy/photographic backgrounds.
            probe = np.array(img.convert("RGB"))
            candidate = preprocess.detect_background_color(probe)
            coverage = preprocess.background_coverage(probe, candidate)
            if coverage >= 0.20:
                bg_method = "color"
                steps.append(f"bg_auto:flat background ({coverage:.0%} coverage)")
            elif segment.rmbg_available() or segment.rembg_available():
                bg_method = "ai"
                steps.append(f"bg_auto:no flat background ({coverage:.0%}), using ai")
            else:
                bg_method = "color"

    if bg_method == "ai" and not (segment.rmbg_available() or segment.rembg_available()):
        warnings.append("ai background removal unavailable (no torch/rembg), using color detection")
        bg_method = "color"

    if bg_method == "ai":
        try:
            ai_start = time.perf_counter()
            img = segment.remove_background_ai(img)
            had_alpha = True
            bg_method = "alpha"
            steps.append("background:ai")
            timings["background_ai"] = round(time.perf_counter() - ai_start, 3)
        except Exception as e:
            warnings.append(f"ai background removal failed ({e}), using color detection")
            bg_method = "color"

    bg_color = None
    if bg_method == "alpha" and preprocess.has_alpha(img):
        bg_color = _pick_chroma_key(np.array(img.convert("RGB")))
        img = _composite_on_key(img, bg_color, opts.alpha_threshold)
        steps.append(f"background:alpha->{bg_color}")
    else:
        img = img.convert("RGB")

    img_array = np.array(img)
    stage = mark("prepare", stage)

    # --- optional upscale -------------------------------------------------
    # Plain 2x Lanczos, up to max_size. Small text (8-14 px letters) survives
    # denoise and speckle filtering only when traced at 2x: on a 1120x1912
    # invite, everything under 20 px came out garbled at 1x and readable down
    # to 10 px at 2x. The ONNX (anime) upscaler made text worse, and the old
    # ">= 1024px: skip" rule meant real-size uploads were never upscaled.
    # The layered engine (flat logos) gains little from it and gets ~4x
    # slower, so it traces at the original size (see layered_input below).
    pre_upscale_array = None
    if opts.upscale:
        longest = max(img_array.shape[:2])
        scale = 2.0 if not opts.max_size else min(2.0, opts.max_size / longest)
        if scale >= 1.25:
            pre_upscale_array = img_array
            img_array = preprocess.upscale_lanczos(img_array, scale)
            steps.append(f"upscale:lanczos {img_array.shape[1]}x{img_array.shape[0]}")
            stage = mark("upscale", stage)
        else:
            steps.append("upscale:skipped (already near max_size)")

    # --- size guard -------------------------------------------------------
    limited = preprocess.limit_size(img_array, opts.max_size)
    if limited.shape != img_array.shape:
        steps.append(f"resize:{limited.shape[1]}x{limited.shape[0]}")
        img_array = limited
    # SAM 3 segments this copy, before denoise/posterize: on tech.png the
    # filtered image dropped SAM 3's only "logo" score from 0.55 to 0.38,
    # under the 0.5 cutoff, and the SVG came out empty
    segment_array = img_array

    # --- denoise ----------------------------------------------------------
    # Runs before posterize and mode detection so both see clean colors.
    denoise_passes = 0
    if opts.denoise == "low":
        denoise_passes = 1
    elif opts.denoise == "high":
        denoise_passes = 2
    elif opts.denoise == "auto":
        complexity = preprocess.color_complexity(img_array)
        if complexity > preprocess.NOISE_COMPLEXITY_TRIGGER:
            denoise_passes = 2
            steps.append(f"denoise:auto ({complexity} colors sampled)")
    if denoise_passes:
        img_array = preprocess.denoise(img_array, passes=denoise_passes)
        if opts.denoise != "auto":
            steps.append(f"denoise:{opts.denoise}")
        stage = mark("denoise", stage)

    # The layered engine gets exactly its old input: the original-size image,
    # denoised at original size. Denoising at 2x is relatively weaker, and
    # the layered trace of the leftover grain came out with wobbly strokes.
    layered_input = img_array
    if pre_upscale_array is not None:
        layered_input = pre_upscale_array
        passes = denoise_passes
        if opts.denoise == "auto":
            passes = 2 if preprocess.color_complexity(layered_input) > preprocess.NOISE_COMPLEXITY_TRIGGER else 0
        if passes:
            layered_input = preprocess.denoise(layered_input, passes=passes)

    # --- background color detection (non-alpha path) ----------------------
    if bg_method == "color":
        bg_color = preprocess.detect_background_color(img_array)
        steps.append(f"background:color->{bg_color}")

    # --- posterize --------------------------------------------------------
    estimated = preprocess.estimate_color_count(img_array)
    trace_array = img_array
    if opts.posterize == "off":
        pass
    elif opts.posterize == "auto":
        if estimated > POSTERIZE_TRIGGER:
            trace_array = preprocess.posterize(img_array, DEFAULT_POSTERIZE_COLORS)
            steps.append(f"posterize:{DEFAULT_POSTERIZE_COLORS} (estimated {estimated})")
    else:
        trace_array = preprocess.posterize(img_array, int(opts.posterize))
        steps.append(f"posterize:{int(opts.posterize)}")
    stage = mark("posterize", stage)

    # --- color vs binary --------------------------------------------------
    if opts.color_mode == "binary":
        is_bw = True
    elif opts.color_mode == "color":
        is_bw = False
    elif bg_method == "none":
        # Keeping the background requires color layers.
        is_bw = False
    else:
        is_bw = preprocess.is_effectively_black_and_white(img_array)
    steps.append(f"mode:{'binary' if is_bw else 'color'}")

    # --- trace ------------------------------------------------------------
    trace_img = Image.fromarray(trace_array)
    engine = "vtracer"
    layered_used = False

    # Layered engine: segment colors first, then binary-trace each color's
    # mask. Produces flat fills and smooth curves by construction. Applies
    # to color designs with a small true palette; anything else falls
    # through to the classic vtracer path.
    # Layered is the primary engine at every detail level. The detail
    # level sets how rich a palette it will carry: higher detail keeps
    # more distinct color layers (shading bands, accents) before falling
    # back to classic. Object-wise tracing is opt-in only (engine=sam3, or
    # the older name engine=sam2): SAM 2 dropped whole regions of flat art —
    # a suit body, a face — and auto must never gamble with completeness.
    # SAM 3 covers far more, but has not earned a place in auto yet.
    if opts.engine in ("auto", "layered") and not is_bw:
        layer_cap = {"low": 8, "medium": 12, "high": 18}.get(detail, 12)
        # how aggressively near-identical colors unify: low detail flattens
        # shading into its parent color, high detail keeps shading bands
        merge_de = {"low": 20.0, "medium": 14.0, "high": 8.0}.get(detail, 14.0)
        k = min(24, layer_cap * 2)
        if isinstance(opts.posterize, int):
            k = max(2, min(opts.posterize, 24))
            layer_cap = max(layer_cap, k)
        try:
            layered_result = layered.layered_trace(
                layered_input, preset, bg_color if bg_method != "none" else None,
                opts.bg_tolerance, k=k, max_layers=layer_cap, merge_de=merge_de,
            )
        except Exception as e:
            warnings.append(f"layered engine failed ({e}), using classic vtracer")
            layered_result = None
        if layered_result is not None:
            svg, info = layered_result
            engine = "layered"
            layered_used = True
            steps.append(f"trace:layered ({info['layers']} layers, palette {info['palette_size']})")
        elif opts.engine == "layered":
            warnings.append("design has too many colors for the layered engine, using classic vtracer")
        stage = mark("trace", stage)

    if layered_used:
        pass
    elif opts.engine in ("sam3", "sam2"):
        # both names mean object-wise tracing: SAM 3, falling back to SAM 2
        if segment.object_tracing_available():
            try:
                svg, segmenter, seg_warnings = segment.vectorize_object_wise(
                    trace_img, preset, is_bw, max_masks=opts.max_masks,
                    segment_img=Image.fromarray(segment_array),
                )
                warnings.extend(seg_warnings)
                engine = f"{segmenter}+vtracer"
            except Exception as e:
                warnings.append(
                    f"object-wise tracing failed ({e}), fell back to single-pass vtracer"
                )
                svg = run_vtracer(
                    trace_img, preset, is_bw,
                    "cutout" if bg_method != "none" else "stacked",
                )
        else:
            warnings.append(
                f"engine={opts.engine} needs torch + sam3 (or sam2) installed; "
                "using single-pass vtracer"
            )
            svg = run_vtracer(
                trace_img, preset, is_bw, "cutout" if bg_method != "none" else "stacked"
            )
    else:
        svg = run_vtracer(
            trace_img, preset, is_bw, "cutout" if bg_method != "none" else "stacked"
        )

    if not layered_used:
        steps.append(f"trace:{engine}")
        stage = mark("trace", stage)

    svg = svgtools.strip_generator_comment(svg)
    paths_traced = svgtools.count_paths(svg)

    # --- background subtraction (classic engine only: the layered engine
    # excludes the background layer during tracing) ------------------------
    removed = 0
    if not layered_used and bg_color and bg_method != "none":
        svg, removed = svgtools.remove_background_paths(svg, bg_color, opts.bg_tolerance)
        steps.append(f"bg_paths_removed:{removed}")
        stage = mark("background_subtract", stage)

    # --- fill consolidation (classic color mode): vtracer fragments one
    # perceptual color into many near-identical fills; unify them ----------
    if not layered_used and not is_bw:
        svg, groups = svgtools.merge_fills(svg, tolerance=opts.palette_tolerance)
        steps.append(f"fills_merged:{groups} colors")

    # --- sliver cleanup (classic only: layered masks are cleaned
    # morphologically before tracing) --------------------------------------
    if not layered_used and opts.clean_slivers:
        try:
            svg = apply_smart_cleanup(
                svg,
                options={
                    "filter_speckle": preset["filter_speckle"],
                    "min_aspect_ratio": preset["min_aspect_ratio"],
                    "max_aspect_ratio": preset["max_aspect_ratio"],
                    "isolation_distance": preset["isolation_distance"],
                    "preserve_enclosed": preset["preserve_enclosed"],
                    "sliver_management": opts.sliver_management,
                },
            )
            steps.append(f"cleanup:{opts.sliver_management}")
        except Exception as e:
            warnings.append(f"sliver cleanup failed ({e}), returning uncleaned SVG")
        stage = mark("cleanup", stage)

    svg = svgtools.ensure_viewbox(svg)

    # --- palette ----------------------------------------------------------
    palette, distinct = svgtools.extract_palette(
        svg, max_colors=opts.max_colors, tolerance=opts.palette_tolerance
    )
    width, height = svgtools.dimensions(svg)
    stage = mark("palette", stage)

    timings["total"] = round(time.perf_counter() - started, 3)

    return {
        "svg": svg,
        "palette": palette,
        "color_count": len(palette),
        "distinct_colors": distinct,
        "path_count": svgtools.count_paths(svg),
        "paths_before_cleanup": paths_traced,
        "background_paths_removed": removed,
        "background_color": bg_color,
        "width": width or source_size[0],
        "height": height or source_size[1],
        "source_width": source_size[0],
        "source_height": source_size[1],
        "engine": engine,
        "detail": detail,
        # is_bw can be a numpy bool, which Flask's JSON encoder rejects
        "binary_mode": bool(is_bw),
        "steps": steps,
        "warnings": warnings,
        "timings": timings,
        "bytes": len(svg.encode("utf-8")),
    }
