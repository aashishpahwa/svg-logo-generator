# SVG Logo Generator

Describe your company in a sentence, get an AI logo, and download it as a clean, editable SVG.

Live at **[svglogogenerator.com](https://svglogogenerator.com)**.

## What it does

| Tool | Route | What you get |
|---|---|---|
| Logo generator | `/` | An AI logo in one of 20 styles (minimalist, emblem, mascot, pixel, art deco and more), traced into vector paths |
| Image to SVG | `/image-to-svg` | Upload any PNG or JPG and get it back as an SVG |
| Icon generator | `/svg-icon-generator` | Single-colour icons from a text prompt |
| Favicon generator | `/svg-favicon-generator` | A favicon set from a prompt or an image |
| Pattern generator | `/svg-pattern-generator` | Seamless SVG patterns |
| QR code generator | `/svg-qr-code-generator` | Styled QR codes as SVG |
| Text generator | `/svg-text-generator` | Text set in a font and converted to outlines |

Every result opens in a built-in SVG editor before you download it.

## How it works

1. **Prompt.** An LLM rewrites your description into an image prompt (`server/promptRefiner.ts`).
2. **Image.** fal.ai generates the logo (`server/imageGen.ts`). The quality tier picks the model.
3. **Trace.** A Python service turns the pixels into layered vector paths: segmentation, colour clustering, vectorising and path cleanup (`svg-api/tracer/`).
4. **Edit and download.** The React app shows the SVG in an editor and saves it to your history.

## Stack

- **Web:** React, Vite, Tailwind, shadcn/ui, wouter
- **Server:** Node.js, Express, TypeScript
- **Tracing:** Python, FastAPI, OpenCV, ONNX (`svg-api/`)
- **Data and auth:** Supabase
- **Payments:** Stripe credits

## Run it locally

You need Node.js 20+ and Python 3.11+.

```bash
git clone https://github.com/aashishpahwa/svg-logo-generator.git
cd svg-logo-generator
cp .env.example .env        # then fill in the keys
npm install
pip install -r requirements.txt
npm run dev
```

The tracing API can also run on its own: see [`svg-api/README.md`](svg-api/README.md).
To deploy on a GPU box, see [`VAST_AI_SETUP.md`](VAST_AI_SETUP.md).

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm run build` | Builds the client and server into `dist/` |
| `npm start` | Runs the production build |
| `npm run check` | Type-checks the project |

---

Built by [Aashish Pahwa](https://aashishpahwa.com) · [Koso](https://koso.ai)
