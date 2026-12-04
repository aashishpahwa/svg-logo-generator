# AI SVG Logo Generator - Design Guidelines

## Design Approach
**Hybrid Approach**: Linear's clean productivity aesthetics + Stripe's polished professionalism
- Prioritize workflow efficiency while maintaining visual appeal
- Single-page application with clear step-by-step progression
- Focus on the generated logo as the hero element

## Layout System
**Spacing Primitives**: Tailwind units of 2, 4, 6, 8, 12, and 16
- Consistent padding/margins using this limited set
- Component spacing: p-6 for cards, gap-4 for form elements
- Section spacing: py-12 for vertical rhythm

**Container Strategy**:
- Main content: max-w-4xl mx-auto
- Logo preview area: Expandable to max-w-6xl for larger displays
- Form elements: max-w-2xl for optimal input width

## Typography Hierarchy
**Font Stack**: Inter (primary) via Google Fonts CDN
- H1 (Main title): text-4xl font-bold
- H2 (Section headers): text-2xl font-semibold
- Body (Instructions/labels): text-base font-normal
- Small (Helper text): text-sm text-gray-600

## Core Components

### Input Section
- Large textarea for logo description (min-h-32, rounded-lg border)
- Visual style selector: Grid of cards (grid-cols-2 md:grid-cols-4 gap-4)
- Each style card: Clickable with icon, label, and subtle border-2 state indication
- Primary CTA button: "Generate Logo" (w-full on mobile, w-auto px-8 on desktop)

### Logo Display Area
- Centered presentation container with subtle border
- Square aspect ratio container (aspect-square max-w-lg mx-auto)
- Loading state: Skeleton placeholder with subtle pulse animation
- Generated logo: Full-width display with white background preserved
- Action buttons below logo: Horizontal button group (gap-3)
  - "Regenerate" (secondary style)
  - "Convert to SVG" (primary style)

### SVG Output Section
- Appears below logo display when conversion triggered
- Code block with syntax highlighting for SVG markup
- Download button with file icon (from Heroicons)
- Copy to clipboard button
- Preview toggle to show raw SVG rendering

### Progress Indicators
- Step counter: "Step 1 of 3" style (text-sm font-medium)
- Visual progress bar when API calls are in progress
- Success/error toast notifications (fixed top-right, slide-in animation)

## Component Library
**Icons**: Heroicons (outline style) via CDN
- Upload icon for input section
- Sparkles icon for generate button
- Download icon for SVG download
- Copy icon for clipboard action
- Check icon for success states

**Buttons**:
- Primary: Solid fill, rounded-lg, px-6 py-3, font-medium
- Secondary: Border-2, rounded-lg, px-6 py-3, font-medium
- Icon buttons: Square p-2, rounded-md

**Cards**:
- Border-based (border-2), rounded-xl
- Padding: p-6 for content
- Hover state: Slight border emphasis (no color mentioned)

## Page Flow
1. **Initial State**: Title + description input + style selector
2. **Generating State**: Disabled form + loading indicator in preview area
3. **Result State**: Logo display + regenerate/convert options
4. **SVG State**: Expanded view with code + download options

## Responsive Behavior
- Mobile (base): Single column, full-width components, stack buttons vertically
- Tablet (md:): Two-column style grid, horizontal button groups
- Desktop (lg:): Optimized spacing, larger preview area, side-by-side layouts where appropriate

## Animations
**Minimal & Purposeful**:
- Fade-in for logo appearance (duration-300)
- Slide-down for SVG code reveal (duration-500)
- Button press feedback (scale-95 transform)
- No continuous or distracting animations

## Accessibility
- Clear labels for all inputs
- Keyboard navigation for style selection grid
- Focus visible states on all interactive elements
- Descriptive aria-labels for icon-only buttons
- Status announcements for API call states