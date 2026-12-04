"""SVG tracing API — image in, SVG out.

Run:  uvicorn app:app --host 0.0.0.0 --port 8008
Docs: http://localhost:8008/docs
"""

import asyncio
import os
import re
from typing import Any

from enum import Enum

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, Response
from PIL import Image
from starlette.concurrency import run_in_threadpool

from tracer import options, preprocess, presets, segment
from tracer.pipeline import TraceOptions, trace

API_KEY = os.environ.get("SVG_API_KEY", "").strip()
MAX_CONCURRENCY = int(os.environ.get("SVG_API_MAX_CONCURRENCY", "2"))
MAX_UPLOAD_MB = options.MAX_UPLOAD_MB
FETCH_TIMEOUT = options.FETCH_TIMEOUT

Image.MAX_IMAGE_PIXELS = 300_000_000

app = FastAPI(
    title="SVG Tracing API",
    version="1.0.0",
    description="Raster image to production-ready SVG. Built for n8n + ComfyUI pipelines.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_semaphore = asyncio.Semaphore(max(1, MAX_CONCURRENCY))

class DetailLevel(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"


class Engine(str, Enum):
    auto = "auto"
    layered = "layered"
    classic = "classic"
    sam3 = "sam3"
    sam2 = "sam2"  # older name, same engine as sam3


class ColorMode(str, Enum):
    auto = "auto"
    color = "color"
    binary = "binary"


class BgMethod(str, Enum):
    auto = "auto"
    color = "color"
    ai = "ai"
    none = "none"


class DenoiseMode(str, Enum):
    auto = "auto"
    off = "off"
    low = "low"
    high = "high"


class SliverMode(str, Enum):
    remove = "remove"
    color = "color"
    merge = "merge"


class OutputFormat(str, Enum):
    json = "json"
    svg = "svg"


# Parsing lives in tracer.options so the production Flask backend shares it;
# these wrappers only translate its ImageError into HTTP responses.

_as_choice = options.as_choice
_build_options = options.build_options


def _http(fn):
    def wrapped(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except options.ImageError as e:
            raise HTTPException(status_code=e.status, detail=str(e))
    return wrapped


_decode_base64_image = _http(options.decode_base64_image)
_fetch_url = _http(options.fetch_url)
_open_image = _http(options.open_image)


_IMAGE_KEYS = ("image", "imageData", "image_base64", "data", "image_url", "imageUrl")
_BASE64_KEYS = ("image", "imageData", "image_base64", "data")
_FORM_TYPES = ("multipart/form-data", "application/x-www-form-urlencoded")


async def _resolve_image(request: Request, file, image_url):
    """Find the image across every supported input mode.

    Returns (PIL image, option overrides found in the body, source label).
    Declared parameters cover the multipart and query cases; JSON and raw
    bodies are resolved here so all four modes work from one endpoint.
    """
    content_type = (request.headers.get("content-type") or "").lower()
    is_form = content_type.startswith(_FORM_TYPES)

    form = await request.form() if is_form else {}
    overrides = {
        k: v
        for k, v in form.items()
        if not hasattr(v, "filename") and k not in _IMAGE_KEYS
    }

    # 1. Multipart upload — also what Swagger's "Try it out" sends.
    if file is not None and getattr(file, "filename", None):
        data = await file.read()
        if data:
            return _open_image(data), overrides, file.filename

    # 2. A file uploaded under 'image' rather than 'file'.
    if is_form:
        alt = form.get("image")
        if alt is not None and hasattr(alt, "filename"):
            data = await alt.read()
            if data:
                return _open_image(data), overrides, alt.filename

    # 3. URL from the form field, or from the query string.
    url = image_url or request.query_params.get("image_url")
    if url:
        return _open_image(_fetch_url(str(url))), overrides, str(url)

    # 4. Base64 in a form field.
    if is_form:
        for key in _BASE64_KEYS:
            value = form.get(key)
            if value and not hasattr(value, "filename"):
                return _open_image(_decode_base64_image(str(value))), overrides, key

    # 5. JSON body.
    if content_type.startswith("application/json"):
        try:
            body = await request.json()
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid JSON body: {e}")
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="JSON body must be an object")
        overrides = {k: v for k, v in body.items() if k not in _IMAGE_KEYS}
        for key in _BASE64_KEYS:
            if body.get(key):
                return _open_image(_decode_base64_image(str(body[key]))), overrides, key
        json_url = body.get("image_url") or body.get("imageUrl")
        if json_url:
            return _open_image(_fetch_url(str(json_url))), overrides, str(json_url)
        raise HTTPException(
            status_code=400,
            detail="JSON body needs 'image' (base64 or data URL) or 'image_url'",
        )

    # 6. Raw image bytes as the body. Skipped for form content types, whose
    #    stream the form parser has already consumed.
    if not is_form:
        try:
            body = await request.body()
        except RuntimeError:
            body = b""
        if body:
            return _open_image(body), overrides, "upload"

    raise HTTPException(
        status_code=400,
        detail=(
            "No image supplied. Attach a file to the 'file' field, or send JSON "
            "with 'image' (base64/data URL) or 'image_url', or POST the raw image "
            "bytes with an image/* content type."
        ),
    )


def _check_key(request: Request) -> None:
    if not API_KEY:
        return
    supplied = request.headers.get("x-api-key") or request.query_params.get("api_key")
    if supplied != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


def _svg_filename(source: str | None) -> str:
    stem = os.path.splitext(os.path.basename(source or "traced"))[0] or "traced"
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem)[:80]
    return f"{stem}.svg"


# --- routes ----------------------------------------------------------------

@app.get("/")
def root():
    return {
        "service": "SVG Tracing API",
        "docs": "/docs",
        "endpoints": {
            "POST /vectorize": "image -> SVG (JSON or raw SVG via ?format=svg)",
            "GET /health": "readiness + available features",
            "GET /presets": "detail level parameters",
        },
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "detail_levels": list(presets.DETAIL_LEVELS),
        "features": {
            # key kept for existing clients: true when object-wise tracing works
            "sam2_high_detail": segment.object_tracing_available(),
            "sam3": segment.sam3_available(),
            "sam2": segment.sam2_available(),
            "ai_background_removal": segment.rmbg_available() or segment.rembg_available(),
            "onnx_upscale": preprocess.upscale_available(),
        },
        "limits": {
            "max_upload_mb": MAX_UPLOAD_MB,
            "max_concurrency": MAX_CONCURRENCY,
        },
        "auth_required": bool(API_KEY),
    }


@app.get("/presets")
def list_presets():
    return presets.PRESETS


@app.post(
    "/vectorize",
    summary="Trace an image to SVG",
    response_description="SVG plus palette and per-stage diagnostics, or a raw SVG file when format=svg",
)
async def vectorize(
    request: Request,
    file: UploadFile | None = File(
        None, description="Image to trace. The usual way to send an image."
    ),
    image_url: str | None = Form(
        None,
        description="Alternative to uploading: a URL the API fetches itself. "
        "Handy for ComfyUI, e.g. http://localhost:8188/view?filename=x.png&type=output",
    ),
    detail: DetailLevel = Query(
        DetailLevel.medium,
        description="Tracing preset: sets vtracer detail and, for auto/layered, how many color layers are kept.",
    ),
    engine: Engine = Query(
        Engine.auto,
        description="'auto'/'layered': segment colors first, trace each as a smooth "
        "binary mask — flat fills, clean curves; detail level sets how many color "
        "layers are kept (low 8 / medium 12 / high 18). 'classic' is single-pass "
        "vtracer. 'sam3' is experimental object-wise tracing (needs GPU extras; "
        "falls back to SAM 2, then vtracer). 'sam2' is the older name for the same "
        "engine. It can drop regions, so it is never chosen automatically.",
    ),
    color_mode: ColorMode = Query(
        ColorMode.auto, description="'auto' switches near-monochrome art to binary."
    ),
    remove_background: bool = Query(True, description="Master switch for background removal."),
    bg_method: BgMethod = Query(
        BgMethod.auto,
        description="'auto' = alpha if present, else AI if installed, else corner-color detection.",
    ),
    bg_tolerance: float = Query(
        30.0, ge=0, description="How close a fill must be to the background color to be dropped."
    ),
    alpha_threshold: int = Query(
        128, ge=1, le=255, description="Alpha cutoff for transparent sources."
    ),
    denoise: DenoiseMode = Query(
        DenoiseMode.auto,
        description="Edge-preserving denoise before tracing. 'auto' applies it to "
        "noisy input (JPEG, AI-generated art) and skips flat digital art. "
        "Critical for text: without it, noisy letters trace with missing pieces.",
    ),
    posterize: str = Query(
        "auto", description="'auto' (quantize only if >64 colors), 'off', or a color count 2-256."
    ),
    clean_slivers: bool = Query(True, description="Run the sliver-removal pass."),
    sliver_management: SliverMode = Query(
        SliverMode.remove, description="Delete slivers, repaint them, or merge them into a neighbor."
    ),
    max_colors: int = Query(16, ge=1, le=256, description="Cap on the reported palette."),
    palette_tolerance: float = Query(
        12.0, ge=0, description="CIE76 dE below which two colors count as one."
    ),
    max_size: int = Query(
        2560, ge=0, description="Longest edge before tracing; 0 disables. Main runtime lever."
    ),
    upscale: bool = Query(False, description="2x ONNX upscale for inputs under 1024px."),
    max_masks: int = Query(25, ge=1, le=200, description="sam3/sam2 engine only: mask cap."),
    format: OutputFormat = Query(
        OutputFormat.json, description="'svg' returns the raw SVG file instead of JSON."
    ),
):
    """Convert a raster image into an SVG.

    Send the image one of four ways: a multipart upload (`file`), a URL the
    API fetches (`image_url`), a JSON body with base64 under `image`, or the
    raw image bytes as the body with an `image/*` content type.
    """
    _check_key(request)

    declared = {
        "detail": detail.value,
        "engine": engine.value,
        "color_mode": color_mode.value,
        "remove_background": remove_background,
        "bg_method": bg_method.value,
        "bg_tolerance": bg_tolerance,
        "alpha_threshold": alpha_threshold,
        "denoise": denoise.value,
        "posterize": posterize,
        "clean_slivers": clean_slivers,
        "sliver_management": sliver_management.value,
        "max_colors": max_colors,
        "palette_tolerance": palette_tolerance,
        "max_size": max_size,
        "upscale": upscale,
        "max_masks": max_masks,
        "format": format.value,
    }

    img, overrides, source = await _resolve_image(request, file, image_url)
    raw = {**declared, **{k: v for k, v in overrides.items() if v is not None}}
    opts = _build_options(raw)
    output = _as_choice(raw.get("format"), ("json", "svg"), "json")

    async with _semaphore:
        try:
            result = await run_in_threadpool(trace, img, opts)
        except HTTPException:
            raise
        except Exception as e:
            print(f"[vectorize] failed: {e}")
            import traceback

            traceback.print_exc()
            raise HTTPException(status_code=500, detail=f"Tracing failed: {e}")

    if output == "svg":
        return Response(
            content=result["svg"],
            media_type="image/svg+xml",
            headers={
                "Content-Disposition": f'attachment; filename="{_svg_filename(source)}"',
                "X-Svg-Palette": ",".join(result["palette"]),
                "X-Svg-Path-Count": str(result["path_count"]),
                "X-Svg-Engine": result["engine"],
            },
        )

    return JSONResponse({"success": True, **result})


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": exc.detail},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Report bad parameters in the same envelope as every other error."""
    problems = []
    for err in exc.errors():
        location = ".".join(str(part) for part in err.get("loc", []) if part != "body")
        problems.append(f"{location}: {err.get('msg', 'invalid value')}")
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "error": "Invalid parameters — " + "; ".join(problems),
            "details": exc.errors(),
        },
    )
