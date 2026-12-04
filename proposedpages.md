# Proposed New Pages for SEO Strategy

To maximize our ranking potential for "svg logo generator" and related keywords, we should create dedicated landing pages that target specific search intents. Here is the proposed site structure and content strategy.

## 1. AI Favicon Generator (`/favicon-generator`)
**Target Keywords:** `ai favicon generator`, `svg favicon generator`, `favicon maker`, `website icon generator`

**Content Strategy:**
- **H1:** Free AI Favicon Generator - Create SVG Favicons Instantly
- **Description:** A specialized version of the generator focused on creating simple, legible icons suitable for browser tabs.
- **Features:**
  - Preview how the favicon looks in browser tabs (light/dark mode).
  - One-click export to `.ico` and `.svg`.
  - Preset prompts for "simple", "bold", "recognizable at 16x16px".

## 2. AI Icon Generator (`/ai-icon-generator`)
**Target Keywords:** `ai svg icon`, `icon generator`, `vector icon maker`, `app icon generator`

**Content Strategy:**
- **H1:** AI SVG Icon Generator - Create Custom Vector Icons
- **Description:** Generate consistent icon sets for UI/UX, apps, and websites.
- **Features:**
  - "Icon Set" mode (generate 4 related icons).
  - Style presets: "Outline", "Solid", "Flat", "3D".

## 3. AI SVG Vector Converter (`/svg-vectorizer`)
**Target Keywords:** `ai svg vector`, `image to svg ai`, `vectorize image`, `jpg to svg ai`

**Content Strategy:**
- **H1:** AI Image to SVG Vector Converter
- **Description:** Focus on the "conversion" aspect. Even if it uses the same backend, the copy should emphasize "uploading" or "transforming" existing concepts into vectors.
- **Features:**
  - Comparison slider (Raster vs. Vector).
  - Technical details about the vectorization engine (VTracer).

## 4. Style-Specific Landing Pages
Create pages for the most popular logo styles to capture long-tail traffic.

- **Minimalist Logo Generator** (`/styles/minimalist`)
  - **Keywords:** `minimalist logo maker`, `clean logo generator`
- **Vintage Logo Generator** (`/styles/vintage`)
  - **Keywords:** `retro logo maker`, `vintage badge generator`
- **Tech & Startup Logo Generator** (`/styles/tech`)
  - **Keywords:** `startup logo maker`, `tech company logo`

## 5. Blog / Knowledge Hub (`/blog`)
To build authority and internal linking.
- "How to Optimize SVG Logos for Web Performance"
- "Raster vs. Vector: Why You Need an SVG Logo"
- "Top 10 AI Logo Styles for 2025"

## Implementation Plan
1.  **Router Update:** Add routes in `App.tsx` for these new pages.
2.  **Component Reuse:** Refactor `Home.tsx` to accept "mode" props (e.g., `<Generator mode="favicon" />`) so we can reuse the core logic while changing the wrapper content and prompts.
3.  **Dynamic Metadata:** Ensure each route uses `react-helmet-async` to inject unique Title Tags and Meta Descriptions.
