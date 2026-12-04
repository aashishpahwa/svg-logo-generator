"""Vector-Vision Python backend (Flask, 127.0.0.1:5001).

A thin HTTP wrapper over the tracing engine in svg-api/tracer, which is the
single source of truth for tracing quality — the same code that powers the
standalone local API. The Node server (server/routes.ts) is the only
intended caller; this process binds to loopback and is never exposed.

Endpoints
    GET  /health      readiness + which optional features loaded
    POST /remove-bg   {imageData}              -> {imageUrl, success}
    POST /vectorize   image + options          -> {svg, palette, ..., success}

/vectorize accepts both the web app's camelCase parameters (detailLevel,
removeBackground, ...) and the engine's snake_case ones (detail, engine,
denoise, ...); see tracer/options.py for the mapping.
"""

import base64
import io
import os
import sys
import traceback

# The engine lives beside this repo's standalone API; import it in place
# rather than keeping a second copy that would drift.
_TRACER_ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "svg-api")
sys.path.insert(0, os.path.abspath(_TRACER_ROOT))

from flask import Flask, jsonify, request  # noqa: E402
from PIL import Image  # noqa: E402

from tracer import options, preprocess, presets, segment  # noqa: E402
from tracer.pipeline import trace  # noqa: E402

app = Flask(__name__)

PORT = int(os.environ.get("PYTHON_BACKEND_PORT", "5001"))


def _data_url(img: Image.Image) -> str:
    buffered = io.BytesIO()
    img.save(buffered, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffered.getvalue()).decode("utf-8")


def _error(message: str, status: int = 500):
    return jsonify({"success": False, "error": message}), status


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "detail_levels": list(presets.DETAIL_LEVELS),
            "features": {
                "sam2": segment.object_tracing_available(),
                "sam3": segment.sam3_available(),
                "ai_background_removal": segment.rmbg_available() or segment.rembg_available(),
                "onnx_upscale": preprocess.upscale_available(),
            },
        }
    )


@app.route("/remove-bg", methods=["POST"])
def remove_background_endpoint():
    try:
        body = request.get_json(silent=True) or {}
        image_data = body.get("imageData") or body.get("image")
        if not image_data:
            return _error("No image data provided", 400)
        img = options.open_image(options.decode_base64_image(str(image_data)))
        if not (segment.rmbg_available() or segment.rembg_available()):
            return _error("Background removal unavailable: install the GPU extras", 503)
        output = segment.remove_background_ai(img)
        return jsonify({"imageUrl": _data_url(output), "success": True})
    except options.ImageError as e:
        return _error(str(e), e.status)
    except Exception as e:
        print(f"[remove-bg] failed: {e}")
        traceback.print_exc()
        return _error(str(e))


@app.route("/vectorize", methods=["POST"])
def vectorize():
    try:
        body = request.get_json(silent=True) or {}
        # query-string values are accepted too, so a caller can keep the
        # image in the body and the tuning in the URL
        raw = {**request.args.to_dict(), **body}
        img, source = options.image_from_payload(raw)
        opts = options.build_options(raw)
    except options.ImageError as e:
        return _error(str(e), e.status)

    try:
        print(f"[vectorize] {img.size[0]}x{img.size[1]} from {source[:60]} "
              f"detail={opts.detail} engine={opts.engine}")
        result = trace(img, opts)
    except Exception as e:
        print(f"[vectorize] failed: {e}")
        traceback.print_exc()
        return _error(f"Vectorization failed: {e}")

    print(f"[vectorize] done: {result['engine']} {result['path_count']} paths "
          f"in {result['timings'].get('total')}s; steps={result['steps']}")
    return jsonify({"success": True, **result})


if __name__ == "__main__":
    print(f"Starting Python vectorization backend on port {PORT}...")
    app.run(host="127.0.0.1", port=PORT, debug=False, threaded=True)
