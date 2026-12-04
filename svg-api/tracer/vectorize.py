"""Thin wrapper around vtracer.

Prefers the in-memory API (no temp files); falls back to the file-based one
for older vtracer builds.
"""

import io
import os
import tempfile
import uuid

import vtracer
from PIL import Image

_HAS_RAW_API = hasattr(vtracer, "convert_raw_image_to_svg")


def _params(preset: dict, is_bw: bool, hierarchical: str) -> dict:
    return {
        "colormode": "binary" if is_bw else "color",
        "hierarchical": hierarchical,
        "mode": "spline",
        "filter_speckle": int(preset["filter_speckle"]),
        "color_precision": int(preset["color_precision"]),
        "layer_difference": int(preset.get("layer_difference", 50)),
        "corner_threshold": int(preset.get("corner_threshold", 20)),
        "length_threshold": float(preset["length_threshold"]),
        "max_iterations": int(preset["max_iterations"]),
        "splice_threshold": int(preset["splice_threshold"]),
        "path_precision": int(preset["path_precision"]),
    }


def run_vtracer(
    img: Image.Image, preset: dict, is_bw: bool = False, hierarchical: str = "stacked"
) -> str:
    """Trace a PIL image and return the SVG string."""
    params = _params(preset, is_bw, hierarchical)

    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    png_bytes = buffer.getvalue()

    if _HAS_RAW_API:
        return vtracer.convert_raw_image_to_svg(png_bytes, img_format="png", **params)

    tmp_dir = os.path.join(tempfile.gettempdir(), "svg-api")
    os.makedirs(tmp_dir, exist_ok=True)
    job = str(uuid.uuid4())
    tmp_png = os.path.join(tmp_dir, f"{job}.png")
    tmp_svg = os.path.join(tmp_dir, f"{job}.svg")
    try:
        with open(tmp_png, "wb") as f:
            f.write(png_bytes)
        vtracer.convert_image_to_svg_py(tmp_png, tmp_svg, **params)
        if not os.path.exists(tmp_svg):
            raise RuntimeError("vtracer produced no output file")
        with open(tmp_svg, "r") as f:
            return f.read()
    finally:
        for path in (tmp_png, tmp_svg):
            try:
                os.remove(path)
            except OSError:
                pass
