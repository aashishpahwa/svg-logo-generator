# SVG Tracing API

Image in, SVG out. A standalone local service that runs the same tracing
pipeline as the SVG Logo Generator web app, with no database, auth, or credit
system attached.

Interactive docs are served at `http://localhost:8008/docs` once running.

---

## Quick start (Windows)

Double-click **`start.bat`**.

On the first run it creates a virtual environment and installs
dependencies, which takes a few minutes. Every run after that just starts
the server. When it prints the banner, the API is live at
`http://localhost:8008`.

To use a different port:

```bat
set PORT=9000 && start.bat
```

## Quick start (Linux / macOS)

```bash
cd svg-api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
./start.sh
```

## Verify

```bash
curl http://localhost:8008/health
```

Or open `http://localhost:8008/docs` in a browser. `POST /vectorize` there
has a **Choose File** button and dropdowns for every option, so you can
trace a test image without touching n8n or curl.

Note that `/vectorize` is POST-only — visiting it directly in a browser
returns `{"detail": "Method Not Allowed"}`. That response means the server
is running; use `/health` or `/docs` for a browser check.

### Docker

```bash
docker build -t svg-api .
docker run -p 8008:8008 svg-api
```

If the API runs in Docker and needs to reach ComfyUI on the host, use
`http://host.docker.internal:8008` from n8n and
`http://host.docker.internal:8188` for ComfyUI URLs.

---

## Configuration

All optional, set as environment variables.

| Variable | Default | Purpose |
|---|---|---|
| `SVG_API_KEY` | *(empty)* | If set, every request must send `X-API-Key`. Empty = no auth. |
| `SVG_API_MAX_CONCURRENCY` | `2` | Simultaneous traces. Raise on a big CPU, keep low with SAM 3 / SAM 2. |
| `SVG_API_MAX_UPLOAD_MB` | `50` | Rejects larger uploads with 413. |
| `SVG_API_FETCH_TIMEOUT` | `60` | Timeout (seconds) when fetching `image_url`. |
| `SVG_API_UPSCALE_MODEL` | `./models/anime.onnx` | ONNX super-resolution model path. |
| `SVG_API_MODELS_DIR` | `./models` | Where the SAM 3 / SAM 2 checkpoints are downloaded. |
| `SVG_API_SAM3_CHECKPOINT` | `<models dir>/sam3.pt` | SAM 3 checkpoint path. If the file exists it is used as-is, with no Hugging Face call or token. |
| `HF_TOKEN` | *(empty)* | Hugging Face token with access to the gated `facebook/sam3` weights, only needed to download `sam3.pt` the first time. Without the weights `engine=sam3` falls back to SAM 2. |
| `SVG_API_SEGMENTER` | `auto` | `auto` = SAM 3, SAM 2 if SAM 3 is missing. `sam2` or `sam3` forces one (for comparisons). |

---

## Endpoints

### `GET /health`

Readiness plus which optional features are actually installed.

```json
{
  "status": "ok",
  "detail_levels": ["low", "medium", "high"],
  "features": {
    "sam2_high_detail": false,
    "sam3": false,
    "sam2": false,
    "ai_background_removal": false,
    "onnx_upscale": false
  },
  "limits": { "max_upload_mb": 50.0, "max_concurrency": 2 },
  "auth_required": false
}
```

### `GET /presets`

The raw vtracer parameters behind each detail level.

### `POST /vectorize`

The one endpoint that matters. Accepts an image three ways and returns
either JSON or a raw SVG file.

---

## Sending an image

**1. Multipart upload** — field name `file`:

```bash
curl -X POST http://localhost:8008/vectorize \
  -F "file=@design.png" \
  -F "detail=medium" \
  -F "max_colors=12"
```

**2. JSON with a URL** — the API fetches it itself. Best for ComfyUI, since
no binary passes through n8n:

```bash
curl -X POST http://localhost:8008/vectorize \
  -H "Content-Type: application/json" \
  -d '{
        "image_url": "http://127.0.0.1:8188/view?filename=ComfyUI_00001_.png&type=output",
        "detail": "medium",
        "max_colors": 12
      }'
```

**3. JSON with base64** — plain base64 or a `data:image/png;base64,...` URL,
under the key `image` (`imageData`, `image_base64`, and `data` also work):

```bash
curl -X POST http://localhost:8008/vectorize \
  -H "Content-Type: application/json" \
  -d '{"image": "data:image/png;base64,iVBORw0KGgo..."}'
```

**4. Raw body** — POST the bytes with an image content type, options as
query params:

```bash
curl -X POST "http://localhost:8008/vectorize?detail=low&posterize=8" \
  -H "Content-Type: image/png" \
  --data-binary @design.png
```

Accepted formats: PNG, JPEG, WebP, GIF, BMP, TIFF. RGBA transparency is
detected and used automatically.

Options can be sent as form fields, JSON keys, or query params — query
params work alongside any body type.

---

## Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `detail` | `low` \| `medium` \| `high` | `medium` | Curve-fit preset AND color richness of the layered engine: how many color layers are kept (8 / 12 / 18) and how finely shading bands are separated instead of flattened into their parent color. |
| `engine` | `auto` \| `layered` \| `classic` \| `sam3` \| `sam2` | `auto` | `layered` segments colors first and traces each color as a smooth binary mask — flat fills, clean curves. `auto` uses it whenever the design qualifies and falls back to `classic` single-pass vtracer. `sam3` (needs GPU extras) is experimental object-wise tracing: SAM 3 finds the logo's elements from text prompts, each is traced separately, and the paths are merged. It falls back to SAM 2, then to `classic`. `sam2` is the older name for the same engine. Never chosen automatically. |
| `color_mode` | `auto` \| `color` \| `binary` | `auto` | `auto` detects near-monochrome art and switches to binary, which is much cleaner for line art and silhouettes. |
| `remove_background` | bool | `true` | Master switch for background removal. |
| `bg_method` | `auto` \| `color` \| `ai` \| `none` | `auto` | `auto` = alpha if present; else flat-color removal when the image has a confident flat background (lossless, right for flat art); else AI when installed. Salient-object AI is for photos/busy backgrounds — on flat art it can delete parts of the design, so auto avoids it there. |
| `bg_tolerance` | float | `30` | How close a fill must be to the background color to get dropped. Higher removes more. |
| `alpha_threshold` | int 1–255 | `128` | Alpha cutoff when the source is transparent. Raise to trim soft edges. |
| `denoise` | `auto` \| `off` \| `low` \| `high` | `auto` | Edge-preserving bilateral filter before tracing. `auto` applies it to noisy input (JPEG, AI-generated art) and skips flat digital art. |
| `posterize` | `auto` \| `off` \| int 2–256 | `auto` | `auto` quantizes to 24 colors only when the image has >64 estimated colors. Set an integer to force it. |
| `clean_slivers` | bool | `true` | Runs the sliver-removal pass (thin shards, isolated specks). |
| `sliver_management` | `remove` \| `color` \| `merge` | `remove` | What to do with detected slivers: delete, repaint with the nearest neighbor's fill, or merge geometry into it. |
| `max_colors` | int 1–256 | `16` | Cap on the reported palette (does not alter the SVG). |
| `palette_tolerance` | float | `12` | CIE76 ΔE below which two colors count as one in the palette. |
| `max_size` | int | `2560` | Longest edge before tracing; `0` disables. The main runtime lever. |
| `upscale` | bool | `false` | 2× ONNX upscale for small inputs (<1024px). Needs a model file. |
| `max_masks` | int | `25` | `sam3`/`sam2` engine only: mask cap. Raise for busy designs, at a cost in time. |
| `format` | `json` \| `svg` | `json` | Response shape. |

### vtracer overrides

Any of these override the preset for one request:
`filter_speckle`, `color_precision`, `layer_difference`, `corner_threshold`,
`length_threshold`, `max_iterations`, `splice_threshold`, `path_precision`.

```bash
curl -X POST http://localhost:8008/vectorize \
  -F "file=@design.png" -F "filter_speckle=8" -F "color_precision=8"
```

---

## Response

### `format=json` (default)

```json
{
  "success": true,
  "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>",
  "palette": ["#c81e3c", "#1450aa", "#efbe1d"],
  "color_count": 3,
  "distinct_colors": 4,
  "path_count": 10,
  "paths_before_cleanup": 13,
  "background_paths_removed": 3,
  "background_color": "#ffffff",
  "width": 512,
  "height": 512,
  "source_width": 512,
  "source_height": 512,
  "engine": "vtracer",
  "detail": "medium",
  "binary_mode": false,
  "steps": ["background:color->#ffffff", "posterize:24 (estimated 74)", "mode:color", "trace:vtracer", "bg_paths_removed:3", "cleanup:remove"],
  "warnings": [],
  "timings": {"prepare": 0.002, "posterize": 0.653, "trace": 0.054, "total": 0.712},
  "bytes": 10237
}
```

| Field | Meaning |
|---|---|
| `svg` | The SVG markup. Always has a `viewBox`, so it scales correctly in Illustrator, Inkscape, and Cricut Design Space. |
| `palette` | Distinct fills after perceptual merging, capped at `max_colors`. |
| `path_count` | Paths in the final SVG. `0` means everything got removed — see troubleshooting. |
| `background_paths_removed` | How many paths the background pass deleted. |
| `steps` | Ordered log of what actually ran. The first thing to read when output looks wrong. |
| `warnings` | Non-fatal problems, e.g. a requested feature not being installed. Always worth logging. |
| `timings` | Per-stage seconds. |

### `format=svg`

Returns the raw SVG with `Content-Type: image/svg+xml` and a
`Content-Disposition` filename, so it drops straight into a file node.
Metadata comes back in headers:

- `X-Svg-Palette` — comma-separated hex colors
- `X-Svg-Path-Count`
- `X-Svg-Engine`

### Errors

Non-2xx responses are always shaped:

```json
{ "success": false, "error": "Unsupported or corrupt image: ..." }
```

| Status | Cause |
|---|---|
| `400` | No image, bad base64, unreadable image, unfetchable URL |
| `401` | `SVG_API_KEY` set and `X-API-Key` missing/wrong |
| `413` | Upload over `SVG_API_MAX_UPLOAD_MB` |
| `422` | A parameter value is out of range or not one of the allowed options |
| `500` | Tracing itself failed |

Note that a **200 with `path_count: 0`** is not an error status but is
almost certainly a failure for your purposes — worth an explicit check.

---

## Optional GPU features

The core install traces on CPU alone. These three need extra packages:

On Windows, `start.bat` installs these automatically on first run: the
full CUDA stack when it detects an NVIDIA GPU (RTX 50-series included —
it uses the cu128 torch build Blackwell requires), or a DirectML stack for
AMD/Intel GPUs plus rembg background removal. Manual install:

```bash
# RTX 50-series needs cu128; older cards can use cu121/cu124
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements-gpu.txt
```

- **`engine=sam3`** (alias `engine=sam2`) — SAM 3 segments the image with
  the text prompts "logo", "text", "letter", "icon" and "shape", traces
  each mask separately, then merges the paths. On the 14 sample logos SAM 3
  covered 95% of the artwork on average, where SAM 2's automatic masks
  covered 71% and dropped whole regions. Still opt-in only, never chosen
  by `auto`. The weights (`facebook/sam3`) are gated: request access on
  Hugging Face and set `HF_TOKEN` (or run `huggingface-cli login`) on the
  server. Without SAM 3 it falls back to SAM 2, and without either to
  single-pass vtracer, with a warning each time. `X-Svg-Engine` says which
  ran (`sam3+vtracer` / `sam2+vtracer`). SAM 3 needs about 4 GB of VRAM
  and `pip install "setuptools<81" pycocotools
  "git+https://github.com/facebookresearch/sam3.git"`. It runs in fp16
  on GPUs without bf16 (RTX 20-series).
- **`bg_method=ai`** — BiRefNet (MIT; falls back to rembg/u2net) instead of
  corner-color detection. Use for photographic or textured backgrounds.
- **`upscale=true`** — 2× ONNX super-resolution for inputs under 1024px.
  Drop a model at `models/anime.onnx` (the repo root has one) or point
  `SVG_API_UPSCALE_MODEL` elsewhere.

Check what is live with `GET /health` — the `features` block never lies about
what is actually importable.

---

## How the pipeline works

```
load image
  └─ transparent?  → threshold alpha, composite onto a chroma key
     opaque?       → AI background removal, or corner-vote background color
  └─ optional 2× upscale (only if the image is under 1024px)
  └─ downscale to max_size
  └─ denoise (bilateral, auto for noisy/JPEG input)
  └─ posterize with k-means if the image has >64 colors
  └─ pick color vs binary mode
  └─ LAYERED ENGINE (default for ≤12-color designs):
  │    k-means → merge near-identical centers in Lab (anchored, not
  │    transitive) → one binary mask per real color → morphological
  │    open/close → 3x mask upsample + Gaussian smoothing → vtracer binary
  │    trace per mask → reassemble largest-first. The background layer is
  │    split by connectivity: components touching the image border are the
  │    page background (dropped); enclosed components are art (kept)
  └─ or CLASSIC: vtracer color mode (or SAM 3 per-element with engine=sam3)
  │    → delete paths matching the background color
  │    → merge near-identical fills into their dominant color
  │    → sliver cleanup: thin shards and isolated specks
  └─ add viewBox, extract palette
```

Two details worth knowing:

**Chroma keying.** For transparent inputs the alpha is hard-thresholded and
composited onto whichever of six candidate colors sits furthest from the
artwork's own palette, then that color's paths are deleted after tracing.
Thresholding rather than blending avoids an antialiased halo of thin paths
around every shape, and picking a far-away key means **white artwork on a
transparent background survives** instead of being deleted along with the
background.

**The layered engine is why output looks flat and professional.** vtracer's
color mode quantizes colors per layer *while* tracing; on real-world input
one perceptual color fragments into a hundred near-identical fills, which
renders as mottled patches and lumpy edges. The layered engine settles the
palette first (k-means, then merging centers the eye cannot distinguish),
then traces each color as a clean binary mask upsampled 2x — so every
region is one flat fill with the smoothest curve fit vtracer can produce.
Merging is anchored to the dominant colors rather than transitive, because
anti-aliased boundaries form a chain of near-identical colors that
transitive merging would collapse into one. Designs with more than 12 real
colors fall back to the classic path automatically.

**Denoising is what makes text and AI art trace correctly.** On JPEG or
AI-generated input, compression ringing and grain fragment each shape into
many small color patches at trace time; vtracer's speckle filter then
deletes the fragments wholesale, and letters come out with missing pieces.
The bilateral denoise pass absorbs that noise into the parent colors first,
and the presets keep `filter_speckle` low (20/8/4) so nothing letter-sized
is ever discarded during tracing — junk removal is left to the smarter
cleanup stage. On a noisy word-art test image this cut the traced pixel
error about 5x versus the web app's preset values.

**Posterization is what makes color tracing work.** vtracer traces flat color
regions. Given a gradient it emits hundreds of near-identical slivers, so
anything with more than ~64 colors gets k-means quantized to 24 first. The
k-means is fitted on a fixed random sample and seeded, so tracing the same
artwork twice produces byte-identical output.

---

## Using the production web app instead (private route)

The same engine is wired into the SVG Logo Generator web app's Python backend,
so the deployed site traces with it too. For your own automations there is
a private route on the web app that skips accounts and credits:

```
POST https://<your-site>/api/private/vectorize
X-API-Key: <PRIVATE_API_KEY>
```

It takes the same JSON body and query parameters as `POST /vectorize` here
(`image` base64 / data URL, or `image_url`; `detail`, `engine`, `denoise`,
`format=svg`, ...) and returns the same response.

Security properties, by design:

- **It does not exist unless `PRIVATE_API_KEY` is set** in the server's
  `.env`. Unset, the path answers 404 like any unknown URL.
- The key is compared in constant time and must be at least 16 characters.
  Generate one with `openssl rand -hex 32` and keep it only in `.env`
  (git-ignored) and in your n8n credential.
- Requests are rate limited (60/min) so a leaked key cannot be used to
  hammer the tracer.
- It talks to the Python backend on loopback only; nothing new is exposed.

There is no Swagger/OpenAPI page on the web app for it — that is only in
this standalone service, which is meant to run on your own machine.

```bash
curl -X POST "https://<your-site>/api/private/vectorize?format=svg&detail=high" \
  -H "X-API-Key: $PRIVATE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"image_url": "http://127.0.0.1:8188/view?filename=ComfyUI_00001_.png&type=output"}'
```

---

## Tests

```bash
python test_api.py
```

Covers all four input modes, the option surface, transparency handling, and
error responses against an in-process client — no server needed.

---

## Notes for anyone comparing this to `server/python_backend.py`

Behavior is deliberately the same, with three differences:

1. **Transparent inputs are chroma-keyed, not flattened onto white.** The
   original composites onto white and then deletes white paths, which also
   deletes any white in the artwork. This picks a key color far from the
   design instead.
2. **A `viewBox` is added.** vtracer emits `width`/`height` only, which
   scales badly in Cricut and Illustrator.
3. **Presets trace conservatively and a denoise stage is added.** The
   upstream `filter_speckle` values (50/40/15) delete letter fragments from
   noisy input during tracing; this service uses 20/8/4 plus an automatic
   edge-preserving bilateral denoise, which measured ~5x better pixel
   fidelity on JPEG word art with fewer output paths.
4. **Two bugs are fixed** (both still present upstream):
   - `SpatialGrid.query` built a `set` of `PathInfo`, which holds a list of
     points and is therefore unhashable. Any path small enough to trigger a
     neighbor lookup raised `unhashable type: 'list'`, silently disabling
     sliver cleanup — reliably on images above roughly 1024px.
   - k-means ran over every pixel, costing ~9s on a 2048px image. Fitting on
     a 200k-pixel sample and assigning the rest via a matmul cuts that to
     ~3s with no visible difference.

---

## Tuning

| Situation | Try |
|---|---|
| Output has too many paths / file too big | `posterize=8` or `12`, raise `filter_speckle` |
| Fine detail is disappearing | `filter_speckle=4`, `clean_slivers=false`, raise `max_size` |
| Traced text has missing letter pieces | make sure `denoise` is not `off`; try `denoise=high` |
| Fine texture you want kept is being smoothed away | `denoise=off` or `denoise=low` |
| Text or thin strokes breaking up | `sliver_management=merge`, `color_mode=binary` for monochrome |
| Background not fully removed | raise `bg_tolerance` to `40`–`60`, or `bg_method=ai` |
| Parts of the artwork got deleted | lower `bg_tolerance` to `10`–`20`, or `remove_background=false` |
| White/near-background details inside the art | already preserved: background is only what touches the image border; enclosed regions of the background color are kept as art |
| Soft/glowy edges leaving fringe | raise `alpha_threshold` to `160`–`200` |
| Layered art tracing as one blob | `engine=sam3` (needs GPU extras) |
| Colors merged that should stay separate | `engine=classic`, or raise `posterize` to set more layers |
| Output looks mottled / fills fragmented | make sure `engine` is not `classic`; on classic, lower `palette_tolerance` merges less, raise merges more |
| Too slow | lower `max_size` to `1536`, `detail=low` |

## Troubleshooting

**`path_count: 0`** — background removal consumed the artwork. Most common
on light-colored art with a white background. Retry with
`remove_background=false` to confirm, then lower `bg_tolerance`.

**Traces are slow.** Runtime scales with pixel count. `max_size=1536` is
usually 2–3× faster than `2560` with little visible loss on a 12in print.
Posterization on a large image costs a few hundred milliseconds by itself.

**Concurrency.** Each request holds a slot from `SVG_API_MAX_CONCURRENCY`;
extra requests queue rather than fail. Keep it at 1–2 if you have SAM 3
or SAM 2 enabled on a single GPU.

**Timeouts.** CPU traces of large images can take 30s+, and SAM 3 / SAM 2
run longer. Set a generous client timeout (900s is what the web app uses).

**"Connection refused" from n8n while the browser works.** Use
`http://127.0.0.1:8008`, not `http://localhost:8008`. The server binds
`0.0.0.0`, which is IPv4 only. On Windows `localhost` resolves to both
`::1` and `127.0.0.1`; browsers try both and fall back to IPv4, but Node
(which n8n runs on) has followed the OS order verbatim since Node 17 and
tries `::1` first, finding nothing there. This bites any Node-based client
on the same machine.

**Reaching the API from elsewhere.** From a Docker container use
`http://host.docker.internal:8008`; from WSL or another machine use the
host's LAN IP. Both need the port allowed through Windows Firewall — which
does not apply to plain `127.0.0.1` traffic on the same machine.
