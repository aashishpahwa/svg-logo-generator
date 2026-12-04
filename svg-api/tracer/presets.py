"""Tracing presets.

Structure follows the Vector-Vision production backend
(server/python_backend.py), with one deliberate change: filter_speckle is
far lower at every level. vtracer applies it while tracing, and on noisy
input (JPEG, AI-generated art) shapes fragment into many small patches that
a high threshold deletes wholesale — entire letters disappear from text
art. Noise is instead removed before tracing by the denoise stage, and
residual junk afterwards by smart cleanup, both of which can judge context
in a way a plain area threshold cannot.
"""

PRESETS = {
    "low": {
        "length_threshold": 4.0,
        "max_iterations": 15,
        "splice_threshold": 40,
        "path_precision": 6,
        "color_precision": 6,
        "filter_speckle": 20,
        "layer_difference": 60,
        "min_aspect_ratio": 0.08,
        "max_aspect_ratio": 12.0,
        "isolation_distance": 8,
        "preserve_enclosed": True,
        "corner_threshold": 30,
    },
    "medium": {
        "length_threshold": 4.0,
        "max_iterations": 20,
        "splice_threshold": 40,
        "path_precision": 8,
        "color_precision": 8,
        "filter_speckle": 8,
        "layer_difference": 50,
        "min_aspect_ratio": 0.05,
        "max_aspect_ratio": 20.0,
        "isolation_distance": 4,
        "preserve_enclosed": True,
        "corner_threshold": 20,
    },
    "high": {
        # Also used by SAM 2 element-wise mode, where each segment is
        # traced in isolation.
        "length_threshold": 3.0,
        "max_iterations": 20,
        "splice_threshold": 40,
        "path_precision": 8,
        "color_precision": 8,
        "filter_speckle": 4,
        "layer_difference": 50,
        "min_aspect_ratio": 0.05,
        "max_aspect_ratio": 20.0,
        "isolation_distance": 4,
        "preserve_enclosed": True,
        "corner_threshold": 20,
    },
}

DETAIL_LEVELS = tuple(PRESETS.keys())


def resolve(detail_level: str, overrides: dict | None = None) -> dict:
    """Return a preset dict, optionally patched with caller overrides."""
    preset = dict(PRESETS.get(detail_level, PRESETS["medium"]))
    if overrides:
        preset.update({k: v for k, v in overrides.items() if v is not None})
    return preset
