"""Layered engine: segment colors first, then trace each color as a binary mask.

vtracer's color mode quantizes per layer while tracing, which fragments
noisy art into hundreds of near-identical fills and lumpy patches. For
designs with a small true palette (the Etsy cut-file case) a cleaner
architecture is:

    k-means the image -> merge near-identical centers in Lab -> one binary
    mask per real color -> morphological cleanup -> 2x upsample of the mask
    -> vtracer binary trace -> reassemble, largest layer first

Each region is traced from a smooth high-resolution mask, so curves come
out clean, and each color is one flat fill by construction.
"""

import re

import cv2
import numpy as np
from PIL import Image

from . import svgtools
from .vectorize import run_vtracer

MAX_LAYER_COLORS = 12       # default cap; callers override per detail level
CENTER_MERGE_DE = 14.0      # Lab distance under which k-means centers unify
MASK_SUPERSAMPLE = 3        # trace masks at 3x for smoother splines

_PATH_RE = re.compile(r"<path[^>]*/>", re.DOTALL)
_FILL_RE = re.compile(r'fill="[^"]*"')


def _rgb_to_hex(rgb) -> str:
    return "#{:02x}{:02x}{:02x}".format(int(rgb[0]), int(rgb[1]), int(rgb[2]))


def build_palette(img_array: np.ndarray, k: int = 16, max_layers: int = MAX_LAYER_COLORS,
                  merge_de: float = CENTER_MERGE_DE):
    """Fit k-means, then merge centers that are the same color to the eye.

    Returns (labels HxW, palette list[(r,g,b)]) or None when the design has
    too many real colors for layered tracing to make sense.
    """
    h, w = img_array.shape[:2]
    pixels = img_array.reshape(-1, 3).astype(np.float32)
    cv2.setRNGSeed(0)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)

    sample = pixels
    if len(sample) > 200_000:
        rng = np.random.default_rng(0)
        sample = pixels[rng.choice(len(pixels), 200_000, replace=False)]
    _, sample_labels, centers = cv2.kmeans(
        sample, min(k, len(sample)), None, criteria, 3, cv2.KMEANS_RANDOM_CENTERS
    )

    # Merge visually-identical centers by anchoring to dominant colors.
    # Deliberately NOT transitive (no union-find): anti-aliased boundaries
    # produce a continuum of centers each within threshold of the next, and
    # transitive merging chains the whole image into one color. Instead the
    # heaviest centers become anchors and every lighter center joins its
    # nearest anchor only if it is close to the anchor itself.
    counts = np.bincount(sample_labels.flatten(), minlength=len(centers))
    order = np.argsort(-counts)
    hexes = [_rgb_to_hex(np.clip(c, 0, 255)) for c in centers]

    anchors: list[int] = []
    assignment = {}
    for i in order:
        best, best_de = None, merge_de
        for a in anchors:
            de = svgtools.color_distance(hexes[i], hexes[a])
            if de < best_de:
                best, best_de = a, de
        if best is None:
            anchors.append(i)
            assignment[i] = i
        else:
            assignment[i] = best

    merged = []
    for a in anchors:
        members = [i for i in range(len(centers)) if assignment[i] == a]
        weights = counts[members].astype(np.float64)
        weights = weights / max(weights.sum(), 1)
        merged.append((centers[members] * weights[:, None]).sum(axis=0))
    merged = np.array(merged, dtype=np.float32)

    if len(merged) > max_layers:
        return None

    # assign every pixel to its merged center via one matmul
    center_sq = np.sum(merged ** 2, axis=1)
    labels = np.empty(len(pixels), dtype=np.int32)
    for start in range(0, len(pixels), 1_000_000):
        chunk = pixels[start:start + 1_000_000]
        scores = center_sq[None, :] - 2.0 * (chunk @ merged.T)
        labels[start:start + 1_000_000] = np.argmin(scores, axis=1)

    palette = [tuple(int(v) for v in np.clip(c, 0, 255)) for c in merged]
    return labels.reshape(h, w), palette


def _split_page_background(mask: np.ndarray):
    """Split a background-colored mask into (page, interior).

    The page is every component touching the image border. Interior
    regions (trims, pom-poms, eye whites) are what remains, minus any
    component hugging the page within a few pixels — those are
    anti-aliasing fragments of the silhouette, not design elements.
    """
    m = mask.astype(np.uint8)
    n, comp = cv2.connectedComponents(m)
    border = np.unique(
        np.concatenate([comp[0, :], comp[-1, :], comp[:, 0], comp[:, -1]])
    )
    border = border[border != 0]
    if len(border) == 0:
        return np.zeros_like(mask), mask
    page = np.isin(comp, border)
    near_page = cv2.dilate(
        page.astype(np.uint8), np.ones((11, 11), np.uint8)
    ).astype(bool)
    touching = np.unique(comp[near_page])
    touching = touching[touching != 0]
    return page, mask & ~np.isin(comp, touching)


def _drop_silhouette_fragments(mask: np.ndarray, near_page: np.ndarray, max_area: float):
    """Remove small components of a mask that hug the page background.

    Anti-aliased blend pixels along the artwork's silhouette cluster into
    whichever palette color sits between the art and the page, producing
    small ticks that hug the outline. Large regions of the same color
    (a face, a cheek) are genuine art and pass through untouched.
    """
    m = mask.astype(np.uint8)
    n, comp, stats, _ = cv2.connectedComponentsWithStats(m)
    if n <= 1:
        return mask
    hugging = np.unique(comp[near_page])
    drop = [
        i for i in hugging
        if i != 0 and stats[i, cv2.CC_STAT_AREA] < max_area
    ]
    if not drop:
        return mask
    return mask & ~np.isin(comp, drop)


def _trace_mask(mask: np.ndarray, preset: dict, scale: int) -> list[str]:
    """Binary-trace one color mask, upsampled and smoothed for clean curves."""
    m = (mask * 255).astype(np.uint8)
    # open kills speckles, close heals pinholes — at mask level, where the
    # decision is unambiguous, unlike post-hoc SVG sliver heuristics
    kernel = np.ones((3, 3), np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, kernel)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, kernel)
    if not m.any():
        return []
    if scale > 1:
        m = cv2.resize(m, None, fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR)
        # Gaussian-then-threshold melts the pixel staircase into a smooth
        # contour before the spline fit ever sees it; a hard threshold alone
        # leaves steps that trace as wobbly edges
        m = cv2.GaussianBlur(m, (0, 0), 2.0)
        _, m = cv2.threshold(m, 127, 255, cv2.THRESH_BINARY)
        # slight dilation so adjacent layers overlap under the layer above,
        # hiding hairline gaps where spline fits of neighboring regions meet
        m = cv2.dilate(m, kernel)
    shape_on_white = 255 - m  # vtracer binary mode traces dark pixels
    img = Image.fromarray(shape_on_white).convert("RGB")
    # mask-specific curve fit: favor long smooth curves over corners, and
    # keep coordinate precision modest — at 3x scale, 3 decimals is plenty
    mask_preset = dict(preset)
    mask_preset.update(corner_threshold=80, length_threshold=6.0, path_precision=3)
    svg = run_vtracer(img, mask_preset, is_bw=True)
    return _PATH_RE.findall(svg)


def layered_trace(img_array: np.ndarray, preset: dict, bg_color: str | None,
                  bg_tolerance: float, k: int = 16, max_layers: int = MAX_LAYER_COLORS,
                  merge_de: float = CENTER_MERGE_DE):
    """Full layered trace. Returns (svg, info) or None to signal fallback."""
    built = build_palette(img_array, k=k, max_layers=max_layers, merge_de=merge_de)
    if built is None:
        return None
    labels, palette = built

    h, w = img_array.shape[:2]
    scale = MASK_SUPERSAMPLE

    layers = []
    for idx, rgb in enumerate(palette):
        hex_color = _rgb_to_hex(rgb)
        area = int((labels == idx).sum())
        # Background match must be tight: only the cluster that IS the
        # background color. A loose RGB threshold here once deleted cream
        # skin tones as "white background" — art colors near the background
        # are still art.
        is_bg = (
            bg_color is not None
            and svgtools.color_distance(hex_color, bg_color) < 8.0
        )
        layers.append((idx, hex_color, area, is_bg))

    # largest first, so smaller layers paint on top and cover the dilation
    layers.sort(key=lambda t: t[2], reverse=True)

    # The page background and its vicinity, computed once from every
    # background-matching cluster. Color alone cannot separate the page
    # from background-colored regions INSIDE the artwork (a white pom-pom
    # on a white page); connectivity can.
    near_page = None
    interior_bg = {}
    if any(is_bg for _, _, _, is_bg in layers):
        page_union = np.zeros((h, w), dtype=bool)
        for idx, _, _, is_bg in layers:
            if is_bg:
                page, interior = _split_page_background(labels == idx)
                page_union |= page
                interior_bg[idx] = interior
        near_page = cv2.dilate(
            page_union.astype(np.uint8), np.ones((11, 11), np.uint8)
        ).astype(bool)

    fragment_area = max(400.0, h * w * 8e-4)

    parts = []
    kept = 0
    for idx, hex_color, area, is_bg in layers:
        if area < max(16, h * w * 1e-5):
            continue
        if is_bg:
            mask = interior_bg.get(idx)
            if mask is None or not mask.any():
                continue
        else:
            mask = labels == idx
            if (
                near_page is not None
                and bg_color is not None
                and svgtools.color_distance(hex_color, bg_color) < 25.0
            ):
                # near-background colors collect anti-aliased silhouette
                # pixels; strip the small fragments hugging the page
                mask = _drop_silhouette_fragments(mask, near_page, fragment_area)
                if not mask.any():
                    continue
        paths = _trace_mask(mask, preset, scale)
        for path in paths:
            parts.append(_FILL_RE.sub(f'fill="{hex_color}"', path, count=1))
        kept += 1

    svg = "\n".join(
        [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
            f'viewBox="0 0 {w * scale} {h * scale}">',
            *parts,
            "</svg>",
        ]
    )
    return svg, {"layers": kept, "palette_size": len(palette)}
