# SVG Logo Generator: design system

## Brief

- **Subject:** svglogogenerator.com. Type a sentence about your company, get an AI logo, trace it
  into an SVG, edit it, download it. Also: image to SVG, icon and favicon generators.
- **Audience:** founders, small businesses, freelancers and developers who need a logo or icon
  that scales. Most are not designers.
- **Job:** get someone from a blank page to a downloaded SVG with zero confusion, and make them
  trust the output enough to pay for credits.
- **Constraints:** existing Vite + React + wouter + Tailwind + shadcn app. Every API contract,
  query param (`?id=`, `returnTo`, `payment=`), stored prompt format and SEO block stays as is.
  Brand name stays "SVG Logo Generator".

## Concepts considered

| | Idea | Anchor | Signature | O / F / Fe / P |
|---|---|---|---|---|
| **A. The trace line** (material) | One vertical line with an anchor handle divides every image: pixels on one side, paths on the other | the product literally turns pixels into paths | the real result: drag the trace line across your own logo, raster left, vector right, zoom in and watch only one side blur | 4 / 5 / 4 / 1 |
| B. Artboard on pasteboard (material) | The site is a vector document: tools are artboards on a grey pasteboard, labelled with real sizes | how design apps look | artboards slide into place like a document opening | 3 / 4 / 5 / 3 |
| C. Bézier system (formal) | Every shape shows its anchor points and handles; hover pulls the handles | the pen tool | buttons bend as you hover | 3 / 3 / 3 / 3 |

**Pick A.** It is the product's own before/after, so it explains the value in one look and cannot
be moved to another brand. Stolen from B: the artboard-on-pasteboard ground (white working
surfaces on a grey pasteboard). Stolen from C: selection anchors as the focus and select state.

## Concept card

```
Idea:        Pixels in, paths out. A trace line separates the raster from the vector everywhere.
Metaphor:    a vector app's tracing pass: pasteboard, artboards, anchors, outline vs preview.
Signature:   Trace compare on the result canvas (drag the line; zoom 4x: pixels blur, paths stay
             sharp). The same line idles over a specimen mark in the hero, scans while a logo
             generates, and sweeps across the screen on every page change.
Emotion:     "Oh, I can do this." Calm, precise, quietly impressive.
Motion verb: trace, then snap. Things draw on left to right behind a line, then snap to anchors.
Screenshot:  a logo split by the trace line: chunky pixels on the left, crisp blue-anchored
             paths on the right, coordinate readout on the handle.
```

## Palette (from a vector app's tracing pass)

| Role | Hex | Use |
|---|---|---|
| `paste` (ground) | `#e4e4e0` | pasteboard behind every artboard |
| `board` | `#ffffff` | artboards: inputs, canvases, panels |
| `ink` | `#111113` | text, primary buttons, vector fills |
| `muted` | `#55575e` | secondary text (6.0:1 on board, 5.0:1 on paste) |
| `line` | `rgba(17,17,19,.14)` | hairlines, artboard edges |
| `anchor` (accent) | `#2340ff` | trace line, anchors, focus ring, selection. Never body text |
| `curtain` | `#111113` | dark sections (footer, generating stage) |

Error red `#d1291b`, success uses ink plus a check, never a green fill.

## Type

- **Supreme** (Fontshare, self-hosted 400/500/700/800): everything. Display at 800 with tight
  negative tracking; UI at 500.
- **Geist Mono** (Google, self-hosted): only real data: coordinates on the trace handle, credit
  costs, counts, file sizes, dates. Never decorative labels.
- Scale: `--t-mega clamp(3rem, 1rem + 6.4vw, 7.5rem)`, `--t-xl clamp(2.25rem, 1.2rem + 3.6vw, 4.5rem)`,
  `--t-l clamp(1.5rem, 1.15rem + 1.5vw, 2.5rem)`, `--t-m 1.25rem`, body 1rem to 1.0625rem, UI 0.875rem,
  meta 0.8125rem.
- Display tracking -0.045em at mega, -0.03em at xl, -0.015em at l. Sentence case everywhere
  (the old site shouted in uppercase mono).

## Grid, shape, rhythm

- 12 columns, gutter `clamp(16px, 2vw, 28px)`, max width 1440. Phones: 4 columns.
- Artboards are white with a 1px `line` border and **4px radius** (one radius rule: 4px on
  boards and inputs, full pill only on chips). Artboards carry a small name label above their
  top-left corner, like a vector app ("Artboard 1 · Describe").
- Section rhythm: tight inside tools, airy (clamp 96 to 160px) between marketing sections.

## Motion language

- Ease: `cubic-bezier(.19,1,.22,1)` (expo out) for reveals, `cubic-bezier(.65,0,.35,1)` for the
  sweep. Hover 0.35s, reveals 0.9s, page sweep 0.7s.
- Treatments, one per role:
  - **Primary buttons:** ink fill traces in from the left edge behind a 2px anchor-blue line;
    label slides 2px; arrow travels 4px. Touch: press scales 0.98.
  - **Cards, thumbnails, style tiles:** selection box snaps on: anchor-blue 1px outline plus four
    corner anchor squares. Same visual as keyboard focus and as the selected state.
  - **Nav links:** a path underline draws left to right ending in an anchor square; current page
    keeps it.
  - **Inline and utility links:** underline at rest, color change.
- **Idle:** the hero specimen's trace line drifts slowly on GSAP's ticker; the pointer steers it on
  desktop; paused off screen; still under reduced motion (it rests at 50%).
- **No Lenis, no WebGL, no loader.** This is a tool with dialogs and an editor; native scroll and
  instant first paint matter more. Page change = trace sweep (clip-path reveal behind a line).

## Composition plan

```
Home (landing)
+-- nav: mark + name | Logo  Image to SVG  Icons  Favicons | credits chip, Account ----+
| H1 (mega, 2 lines, cols 1-8)               | specimen: trace line over a mark (9-12) |
| +- Artboard 1 · Describe ---------------------------------------------------------+ |
| | What does your company do? [large textarea]                          0/500       | |
| | Company name [input]  [toggle] Put the name in the logo                          | |
| | Style  [tile][tile][tile]... horizontal snap row                                 | |
| | More details (optional) [disclosure]                                             | |
| | Quality [Good 2][Better 3][Best 4][Ultra 9]          [Generate logo · 4 credits] | |
| +----------------------------------------------------------------------------------+ |
| Already have a logo? Trace an image into an SVG  ->                                  |
+--------------------------------------------------------------------------------------+
Your recent logos (asymmetric 3-up) -> Community stream (marquee strip)
How it works (3 artboards in a row, each a step of the pipeline, numbered: a real sequence)
Feature statement (large paragraph) -> FAQ (index list accordion) -> footer (dark curtain)

Generating: dark curtain stage, pixel grid with the trace line scanning, honest stage list.
Result ("studio"): canvas artboard (8 cols, trace compare + zoom) | step panel (4 cols:
  1 Generated, 2 Trace to SVG, 3 Export) -> versions strip.
```

## Genericness test (what changed)

- First pass was "white SaaS with a blue accent and rounded cards". Changed: grey pasteboard
  ground with labelled artboards, the trace line as the one recurring device, selection anchors
  as hover/focus, Supreme instead of Inter, sentence case instead of mono caps.
- Dropped the old site's neo-brutalist offset shadows, acid green and `SYSTEM_STATUS` mono jokes:
  they read as template chrome and made a beginner's tool feel like a terminal.

## Decisions

- The SVG editor (`svg-editor.tsx`) is restyled through tokens and its dialog chrome only; its
  2,500 lines of tools are not rewritten.
- SEO copy blocks keep their keyword text; only layout and type change.
- `VITE_UI_FIXTURES=1` builds render the result studio and other logged-in views from fixtures
  (`?fixture=...`) for visual QA. Off in production builds.
