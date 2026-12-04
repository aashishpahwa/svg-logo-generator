"""SVG post-processing: background subtraction and palette extraction.

The palette merge is a direct port of the CIE76 logic that runs in
server/routes.ts, so palettes match what the web app reports.
"""

import re
import xml.etree.ElementTree as ET

SVG_NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG_NS)

_GENERATOR_COMMENT = re.compile(r"<!-- Generator: visioncortex VTracer .*? -->", re.DOTALL)
_HEX_RE = re.compile(r"#([0-9a-fA-F]{6})")


def strip_generator_comment(svg: str) -> str:
    return _GENERATOR_COMMENT.sub("", svg)


def hex_to_rgb(hex_color: str):
    hex_color = hex_color.lstrip("#")
    if len(hex_color) == 3:
        hex_color = "".join(c * 2 for c in hex_color)
    return tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4))


def colors_similar(color1: str, color2: str, tolerance: float) -> bool:
    """Euclidean RGB distance. `tolerance` is scaled by 4.41 to match the
    production backend's scale (tolerance 30 -> distance ~132)."""
    try:
        r1, g1, b1 = hex_to_rgb(color1)
        r2, g2, b2 = hex_to_rgb(color2)
        distance = ((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2) ** 0.5
        return distance < tolerance * 4.41
    except Exception:
        return False


def _path_fill(path) -> str | None:
    fill = path.get("fill", "")
    if fill and fill != "none" and fill.startswith("#"):
        return fill
    style = path.get("style", "")
    if "fill:" in style:
        for part in style.split(";"):
            if "fill:" in part:
                candidate = part.split(":", 1)[1].strip()
                if candidate.startswith("#"):
                    return candidate
    return None


def remove_background_paths(svg: str, target_color: str, tolerance: float = 30):
    """Delete every path whose fill matches the background color.

    Matching is perceptual (CIE76, threshold tolerance/3 so the default 30
    maps to dE 10): the old RGB-distance rule (tolerance * 4.41 = 132)
    deleted cream and pastel art colors as "white background".
    """
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as e:
        print(f"[svgtools] parse failed, skipping bg removal: {e}")
        return svg, 0

    paths = root.findall(f".//{{{SVG_NS}}}path") or root.findall(".//path")
    parent_map = {c: p for p in root.iter() for c in p}
    removed = 0
    de_threshold = max(4.0, tolerance / 3.0)
    for path in paths:
        color = _path_fill(path)
        if color and color_distance(color, target_color) < de_threshold:
            parent = parent_map.get(path)
            if parent is not None:
                parent.remove(path)
                removed += 1
    return ET.tostring(root, encoding="unicode"), removed


def count_paths(svg: str) -> int:
    return len(re.findall(r"<path[\s>]", svg))


# --- Palette (sRGB -> CIE L*a*b*, CIE76 distance) --------------------------

def _to_linear(c: float) -> float:
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_lab(hex_color: str):
    r, g, b = hex_to_rgb(hex_color)
    rl, gl, bl = _to_linear(r), _to_linear(g), _to_linear(b)
    x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047
    y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750
    z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883

    def f(t: float) -> float:
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116

    return 116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))


def color_distance(color1: str, color2: str) -> float:
    l1, a1, b1 = hex_to_lab(color1)
    l2, a2, b2 = hex_to_lab(color2)
    return ((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2) ** 0.5


def extract_palette(svg: str, max_colors: int = 16, tolerance: float = 12.0):
    """Distinct fills, merged at CIE76 dE < tolerance (~5x JND at 12)."""
    seen = []
    all_colors = []
    for match in _HEX_RE.finditer(svg):
        color = f"#{match.group(1).lower()}"
        if color not in all_colors:
            all_colors.append(color)

    for color in all_colors:
        if not any(color_distance(color, existing) < tolerance for existing in seen):
            seen.append(color)

    return seen[:max_colors], len(all_colors)


def dimensions(svg: str):
    """Best-effort (width, height) from the root element."""
    w = re.search(r'<svg[^>]*\bwidth="(\d+(?:\.\d+)?)', svg)
    h = re.search(r'<svg[^>]*\bheight="(\d+(?:\.\d+)?)', svg)
    if w and h:
        return int(float(w.group(1))), int(float(h.group(1)))
    vb = re.search(r'viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"', svg)
    if vb:
        return int(float(vb.group(1))), int(float(vb.group(2)))
    return 0, 0


def ensure_viewbox(svg: str) -> str:
    """Add a viewBox if vtracer omitted one.

    Without it the SVG does not scale cleanly in Illustrator, Inkscape or
    Cricut Design Space — which matters for anything sold as a cut file.
    """
    match = re.search(r"<svg\b[^>]*>", svg)
    if not match:
        return svg
    tag = match.group(0)
    if "viewBox" in tag:
        return svg
    w, h = dimensions(svg)
    if not w or not h:
        return svg
    new_tag = tag[:-1].rstrip() + f' viewBox="0 0 {w} {h}">'
    return svg[: match.start()] + new_tag + svg[match.end() :]


def merge_fills(svg: str, tolerance: float = 12.0):
    """Unify near-identical fills into their dominant color.

    vtracer's color mode fragments one perceptual color into dozens of
    near-identical fills on noisy input. Anchored (non-transitive) merge:
    the heaviest colors become anchors, others join their nearest anchor —
    transitive chaining would collapse anti-aliased continuums entirely.
    Weight is total path-data length per fill, a cheap proxy for area.
    Returns (svg, group_count).
    """
    weights: dict[str, int] = {}
    for match in re.finditer(r'<path[^>]*fill="(#[0-9a-fA-F]{6})"[^>]*d="([^"]*)"', svg):
        color = match.group(1).lower()
        weights[color] = weights.get(color, 0) + len(match.group(2))
    if not weights:
        for match in re.finditer(r'<path[^>]*d="([^"]*)"[^>]*fill="(#[0-9a-fA-F]{6})"', svg):
            color = match.group(2).lower()
            weights[color] = weights.get(color, 0) + len(match.group(1))
    if len(weights) < 2:
        return svg, len(weights)

    anchors: list[str] = []
    mapping: dict[str, str] = {}
    for color in sorted(weights, key=weights.get, reverse=True):
        best, best_de = None, tolerance
        for anchor in anchors:
            de = color_distance(color, anchor)
            if de < best_de:
                best, best_de = anchor, de
        if best is None:
            anchors.append(color)
            mapping[color] = color
        else:
            mapping[color] = best

    def sub(match):
        return f'fill="{mapping.get(match.group(1).lower(), match.group(1))}"'

    return re.sub(r'fill="(#[0-9a-fA-F]{6})"', sub, svg), len(anchors)
