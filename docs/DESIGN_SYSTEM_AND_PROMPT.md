# Shurikly Design System — Full Spec + Reusable Prompt

Extracted from: `src/styles/globals.css`, `tailwind.config.js`, `src/shared/lib/theme-engine.ts`,
`src/shared/components/ui/*`, `src/shared/components/layout/*`, `src/modules/api-studio/*`.

**Stack:** Electron + React 19 + Tailwind 3.4 (HSL CSS variables) + shadcn/ui "new-york" (Radix primitives) +
`class-variance-authority` + `lucide-react` + `framer-motion` + `sonner` + CodeMirror 6 + Inter (400/500/600).

---

## 1. Design personality

Warm, calm, editorial, tool-grade. A "Claude-like" feel: ivory paper canvas, charcoal text, one clay/terracotta
accent used sparingly. Dense desktop-tool ergonomics (small type, 32–36px controls, hairline borders) but with soft
radii, almost no shadow, and gentle motion. Nothing shouts; the accent only marks the active/primary thing.

Principles:
1. Warm neutrals only (never pure gray/blue-gray). Hue ≈ 48–60°, saturation 2–33%.
2. One accent (clay). Status colors are tinted chips, never solid blocks.
3. Hairline borders (1px, low contrast) define structure; shadows are barely there.
4. Everything is a token → themeable at runtime (accent, radius, density, font, glass, contrast, motion).
5. Chrome is darker/warmer than content: sidebar/titlebar = `--sidebar`, content = `--background`.

---

## 2. Color tokens (HSL triplets, used as `hsl(var(--x))`)

### Light (`:root`)
| Token | HSL | Hex | Use |
|---|---|---|---|
| background | 48 33% 97% | #FAF9F5 | app canvas (ivory) |
| foreground | 60 3% 8% | #141413 | body text |
| card / popover | 0 0% 100% | #FFFFFF | cards, dialogs, menus |
| primary | 15 56% 52% | #C96442 | clay accent, CTA, focus ring, selection |
| primary-foreground | 0 0% 100% | #FFF | text on accent |
| secondary / accent | 48 25% 92% | #F0EEE6 | hover surface |
| muted | 53 30% 95% | #F5F4ED | inset surfaces, code bg, tab strip |
| muted-foreground | 51 3% 44% | #73726C | secondary text, placeholders |
| destructive | 0 65% 48% | – | delete / error |
| border | 48 12% 86% | – | hairlines |
| input | 48 12% 84% | – | input borders |
| ring | = primary | | focus |
| sidebar / titlebar | 53 30% 95% | #F5F4ED | window chrome |
| sidebar-foreground | 60 2% 23% | #3D3D3A | |
| sidebar-accent | 50 21% 89% | #E8E6DC | active nav row |
| chart 1–5 | 15 56% 52% · 160 45% 38% · 38 80% 50% · 230 45% 55% · 330 45% 52% | clay · green · amber · blue · pink |

### Dark (`.dark`) — warm charcoal
background 60 3% 15% (#262624) · foreground 48 33% 97% · card/popover/muted 60 2% 18% (#30302E) ·
primary 15 63% 60% (#D97757) · secondary 60 2% 20% · accent 60 2% 21% · muted-foreground 48 5% 60% (#9C9A92) ·
border 60 3% 24% · input 60 3% 26% · sidebar/titlebar 30 3% 12% (#1F1E1D) · sidebar-foreground 50 9% 76% ·
sidebar-accent 60 3% 17% · destructive 0 60% 50% · charts lifted ~8–10% lightness.

### Semantic status (Badge / HTTP methods) — tinted, never solid
- success: `border-emerald-200 bg-emerald-50 text-emerald-700` / dark `border-emerald-900/40 bg-emerald-950/40 text-emerald-400`
- warning: amber, same recipe · info: blue · destructive: red
- Method colors (text): GET emerald-600 · POST amber-600 · PUT blue-600 · PATCH purple-600 · DELETE red-600 ·
  HEAD/OPTIONS slate-600 · GQL pink-600 · WS cyan-600 (dark = `-400`). Method chip bg = same hue `/15`.

### Alternate visual themes (`data-visual-theme` re-tints only accent/surfaces)
modern (indigo 245 75% 60%) · professional (slate-blue 215 50% 38%, radius 0.375rem) · glass (teal 190 90% 42%) ·
midnight (always dark, deep indigo bg 230 28% 8%, cyan accent) · ocean (199 89% 42%) · forest (152 60% 38%) ·
sunset (24 95% 50%) · rose (346 77% 50%) · minimal (near-black accent, radius 0.5rem).
Accent swatches offered to users: Clay #c96442, Graphite #3f3f46, Slate #475f86, Sage #5b7a5a, Ochre #a8792c, Plum #7a4e6e.

---

## 3. Typography

- Sans: Inter 400/500/600, `font-feature-settings: 'rlig' 1, 'calt' 1`, antialiased. User-selectable: Inter, System, Geometric, Serif, Mono.
- Serif (display/editorial only): Tiempos Headline → Copernicus → Iowan Old Style → Source Serif Pro → Charter → Georgia.
- Mono (code/editor): `ui-monospace, 'JetBrains Mono', 'Fira Code', SFMono-Regular, Menlo, Consolas`.
- Base: `html { font-size: calc(16px * var(--ui-scale) * var(--density-factor)) }` → every rem scales (UI scale 0.85–1.2).
- Scale: caption 13/18 · body 14/22 · subtitle 17/24 (-0.01em) · title 22/28 (-0.02em).
  In practice the app is denser: page title 14px/600, subtitle 12px, tabs/tree 12px, chips 10px/700, API-studio body 13px.
- Headings `letter-spacing: -0.021em`; weights only 400/500/600. Numerals use `tabular-nums`.
- Selection: `hsl(var(--primary)/0.22)`.

---

## 4. Spacing, radius, elevation

- Radius: `--radius` 0.625rem (10px). lg = radius, md = radius−2px, sm = radius−4px. Cards/dialogs `rounded-xl`, buttons/inputs `rounded-lg`, chips/badges `rounded-md`, pills/scrollbar `999px`.
- Density presets (`data-layout-style`):
  | | compact | comfortable (default) | spacious |
  |---|---|---|---|
  | density-factor | 0.92 | 1 | 1.06 |
  | radius | 0.375rem | 0.625rem | 0.875rem |
  | control h sm/md/lg | 26/32/36px | 30/36/40px | 34/40/46px |
  | row-h / header-h | 30 / 40px | 36 / 48px | 40 / 52px |
  | content-gap / panel-padding | 0.75 / 0.75rem | 1.25 / 1.25rem | 1.75 / 1.5rem |
  | sidebar width | 11.25rem | 12.5rem | 14rem |
- Shadows (warm-black rgb(31 30 29)): sm `0 1px 2px /.04` · card `0 1px 2px /.04, 0 1px 3px /.06` · md `0 2px 4px -1px /.06, 0 4px 8px -2px /.08` · lg `0 4px 6px -2px /.05, 0 12px 16px -4px /.10` · float (dialogs/toasts) `0 8px 24px -6px /.12, 0 2px 8px -2px /.08, 0 0 0 1px /.04` · glow `0 8px 30px -8px primary/.25`.
- Borders: 1px `border-border` (often `/60` or `/70` for inner dividers, `/40` between tabs).

---

## 5. Motion

- `--motion-scale` multiplies all durations (0 = off; also driven by "reduce motion" + OS pref).
- fast 120ms · base 180ms · slow 280ms. Easing `cubic-bezier(0.22,1,0.36,1)` (out) and `(0.16,1,0.3,1)` (spring).
- fade-in = opacity 0→1 + translateY(4px→0). Dialog = overlay `bg-black/40 backdrop-blur-sm` + slide-in. Buttons `active:scale-[0.98]`. Slider thumb hover scale 1.12.
- Theme/mode switch cross-fades colors for 240ms (`html.theme-switching`). Page FadeIn: y 12→0, 350ms.
- Ambient loops (voice orb): breathe 3.6s, think-rotate 2.8s.

---

## 6. Layout architecture (desktop app shell)

```
┌ TitleBar  h-38/40px  bg-sidebar  border-b  (drag region; logo 18px · app name 12.5px/600 › section 12.5px muted)
├─┬──────────────────────────────────────────────┐
│R│ <main> flex-1 min-h-0 overflow-hidden         │
│a│  ├ PageHeader  h-56px, px-20, border-b/70     │
│i│  │   title 14px/600 + desc 12px muted | actions (gap-2, right)
│l│  └ PageContent px-20 py-20 (or fullBleed split panes via react-resizable-panels)
└─┴──────────────────────────────────────────────┘
```
- **Activity rail:** 52px wide, `bg-sidebar border-r`, icon-only 36×36 buttons (`rounded-lg`, icon 18px, stroke 1.75), primary nav top / secondary (Bug Reports, Settings) bottom. Active = `bg-sidebar-accent` + 3px×20px clay bar on the left edge (rounded-r-full). Right-side tooltips for labels.
- **Workspace (API Studio):** left collection sidebar (tree rows 12px) | resizable center (tab strip 32px → URL bar → request tabs → response) | optional right panels. Postman-like density (`.api-studio-compact` 13px).
- **Tab strip:** h-8, `bg-muted/25`, tabs `max-w-[220px] text-xs`, active = `bg-background`, inactive muted w/ hover `bg-background/60`; method chip (10px bold, tinted bg), close ✕ on hover, dirty dot, drag-reorder with 2px clay insertion bar, middle-click close, double-click rename, right-click context menu, wheel scrolls horizontally, hidden scrollbar.
- **URL bar:** one rounded bordered field (`border-border/80 bg-muted/20`), method dropdown fused on the left (bold colored text, border-r), focus = `border-foreground/25 ring-2 ring-ring/15`, Send as primary button; pasted cURL auto-parses.
- **Settings:** left `SettingsSidebar` + panel of `SettingsGroup` cards (`rounded-xl border-border/70 bg-card shadow-soft hover:shadow-card`, max-w-3xl, `space-y-6`, rows divided by hairlines).
- **Overlays:** dialogs centered `max-w-lg p-6 gap-5 rounded-xl shadow-float`; toasts bottom-right (sonner) styled as cards; context menus everywhere; ConfirmDialog for destructive.
- Window chrome: macOS hiddenInset traffic lights (`padding-left: 4.85rem` on titlebars, removed in fullscreen); `body overflow:hidden`; panels scroll internally.

---

## 7. Component recipes

- **Button** (cva): base `inline-flex gap-2 rounded-lg text-sm font-medium`, focus `ring-2 ring-ring/40 ring-offset-2`, `active:scale-[.98]`, disabled `opacity-50`, svg `size-4`.
  default = `bg-primary text-primary-foreground shadow-sm hover:bg-primary/90` · outline/secondary = `border bg-background shadow-sm hover:bg-accent` · ghost = `hover:bg-accent` · destructive · link. Sizes sm (26–34px, `rounded-md text-xs`) / md / lg / icon (square).
- **Input:** `rounded-lg border-input bg-background text-sm shadow-soft`, placeholder muted, focus `border-foreground/25 ring-2 ring-ring/15` (a *quiet* neutral focus, not loud accent).
- **Card:** `rounded-xl border bg-card shadow-soft`; hover variant `border-foreground/15 shadow-md`. Header `p-5 pb-3`, title 16/600 tight, desc 14 muted. **StatCard:** label 12px muted, value 20/600 `tabular-nums`, 32px icon tile `bg-muted rounded-lg`.
- **Badge:** `rounded-md border px-2 py-0.5 text-xs font-medium` (variants above).
- **Tabs (segmented):** list `h-9 rounded-lg bg-muted p-1`; trigger `rounded-md px-3 text-xs font-medium`, active `bg-background text-foreground shadow-sm`.
- **Empty state:** centered, 48px icon tile (`rounded-xl border bg-muted`), title 15/600, desc 14 muted max-w-sm, CTA button with trailing arrow.
- **Scrollbars:** 10px, transparent track, pill thumb `muted-foreground/.28 → .5` on hover (3px transparent border makes it look thin); `scrollbar-on-hover` for single-line fields.
- **Code editor (CodeMirror):** bg = `--muted`, caret = primary, selection primary/.18–.28, active line accent/.45–.7, GitHub-flavored syntax colors (light: #0550ae props, #0a3069 strings, #cf222e keywords, #116329 types; dark: #79c0ff, #a5d6ff, #ff7b72, #7ee787, #ffa657).
- **Slider:** 5px pill track filled with primary, 16px round thumb with border + soft shadow.
- **Glass surface mode:** `backdrop-filter: saturate(170%) blur(18px)`, panels `card/0.72`.
- **High contrast mode:** border strength ×1.6, darker borders and muted-foreground.
- **Icons:** lucide, 16px in controls, 18px in rail, stroke 1.75, `text-muted-foreground` until hover/active.

---

## 8. UX behaviors worth copying

1. First-paint theme from `localStorage` (`boot-theme.ts`) before React hydrates → no flash. Follows OS `prefers-color-scheme` by default.
2. Theme Studio: live accent picker, radius, UI scale, font, tint-surfaces, glass, contrast, motion speed; presets + JSON import/export.
3. Accent math: user hex → HSL; light mode clamps L 18–58; dark mode lifts L (+26 if <45 else +8, clamp 48–82) and desaturates 6; foreground auto-picked by perceived lightness.
4. Keyboard-first: Enter to send, Esc cancels rename, middle-click close, context menus on everything, tooltips on icon-only controls.
5. Dirty-state indicators, confirm before destructive/close-with-unsaved, toasts for async results, ErrorBoundary per route (keyed by pathname).
6. Compact density by default for expert tools; tables/trees at 12px with 30–36px rows.
7. Local-first trust cues: secrets masked (`SecretInput`), no onboarding fluff, terse copy.

---

## 9. Ready-to-use `globals.css` + Tailwind starter

```css
@import '@fontsource/inter/400.css';
@import '@fontsource/inter/500.css';
@import '@fontsource/inter/600.css';
@tailwind base; @tailwind components; @tailwind utilities;

@layer base {
  :root {
    --background: 48 33% 97%;  --foreground: 60 3% 8%;
    --card: 0 0% 100%;         --card-foreground: 60 3% 8%;
    --popover: 0 0% 100%;      --popover-foreground: 60 3% 8%;
    --primary: 15 56% 52%;     --primary-foreground: 0 0% 100%;
    --secondary: 48 25% 92%;   --secondary-foreground: 60 3% 8%;
    --muted: 53 30% 95%;       --muted-foreground: 51 3% 44%;
    --accent: 48 25% 92%;      --accent-foreground: 60 3% 8%;
    --destructive: 0 65% 48%;  --destructive-foreground: 0 0% 100%;
    --border: 48 12% 86%;      --input: 48 12% 84%;  --ring: 15 56% 52%;
    --radius: 0.625rem;
    --sidebar: 53 30% 95%; --sidebar-foreground: 60 2% 23%;
    --sidebar-accent: 50 21% 89%; --sidebar-border: 48 12% 86%;
    --chart-1: 15 56% 52%; --chart-2: 160 45% 38%; --chart-3: 38 80% 50%; --chart-4: 230 45% 55%; --chart-5: 330 45% 52%;
    --control-h-sm: 1.875rem; --control-h-md: 2.25rem; --control-h-lg: 2.5rem;
    --duration-fast: 120ms; --duration-base: 180ms; --duration-slow: 280ms;
    --ease-out: cubic-bezier(0.22,1,0.36,1); --ease-spring: cubic-bezier(0.16,1,0.3,1);
  }
  .dark {
    --background: 60 3% 15%; --foreground: 48 33% 97%;
    --card: 60 2% 18%; --card-foreground: 48 33% 97%;
    --popover: 60 2% 18%; --popover-foreground: 48 33% 97%;
    --primary: 15 63% 60%; --primary-foreground: 0 0% 100%;
    --secondary: 60 2% 20%; --muted: 60 2% 18%; --muted-foreground: 48 5% 60%;
    --accent: 60 2% 21%; --destructive: 0 60% 50%;
    --border: 60 3% 24%; --input: 60 3% 26%; --ring: 15 63% 60%;
    --sidebar: 30 3% 12%; --sidebar-foreground: 50 9% 76%; --sidebar-accent: 60 3% 17%; --sidebar-border: 60 3% 20%;
  }
  * { @apply border-border; }
  body { @apply bg-background text-foreground antialiased; font-family: Inter, ui-sans-serif, system-ui, sans-serif; font-feature-settings: 'rlig' 1, 'calt' 1; }
  h1,h2,h3,h4 { letter-spacing: -0.021em; }
  ::selection { background-color: hsl(var(--primary) / 0.22); }
}
```
Tailwind `theme.extend`: map every token to `hsl(var(--token))`, `borderRadius` lg/md/sm from `--radius`, the shadow set from §4,
`transitionDuration` fast/base/slow, `transitionTimingFunction` out/spring, `fontSize` caption/body/subtitle/title.

---

# THE PROMPT (copy everything below into Claude / Cursor / v0 for your other app)

```text
You are a senior product designer + front-end engineer. Build the UI of <APP NAME / WHAT IT DOES> using the
"Shurikly" design system described below. Follow it exactly; do not invent a different visual language.

STACK
React 19 + TypeScript, Tailwind CSS 3.4 with HSL CSS-variable tokens, shadcn/ui (new-york style, Radix primitives),
class-variance-authority + tailwind-merge (cn helper), lucide-react icons (16px in controls, 18px nav, stroke 1.75),
framer-motion (sparingly), sonner toasts, Inter 400/500/600. Dark mode via `.dark` class.

PERSONALITY
Warm, calm, editorial, expert-tool dense. Ivory paper canvas, charcoal text, ONE clay accent used only for the
primary action / active indicator / focus. Hairline borders, tiny shadows, soft radii, gentle motion. Nothing loud.

COLOR TOKENS (HSL, consumed as hsl(var(--token)))
Light: background 48 33% 97% (#FAF9F5) · foreground 60 3% 8% · card/popover 0 0% 100% · primary 15 56% 52% (#C96442)
· primary-foreground 0 0% 100% · secondary/accent 48 25% 92% · muted 53 30% 95% · muted-foreground 51 3% 44%
· destructive 0 65% 48% · border 48 12% 86% · input 48 12% 84% · ring = primary · sidebar/titlebar 53 30% 95%
· sidebar-foreground 60 2% 23% · sidebar-accent 50 21% 89%.
Dark: background 60 3% 15% (#262624) · foreground 48 33% 97% · card/muted 60 2% 18% · primary 15 63% 60% (#D97757)
· secondary 60 2% 20% · accent 60 2% 21% · muted-foreground 48 5% 60% · border 60 3% 24% · input 60 3% 26%
· sidebar/titlebar 30 3% 12% · sidebar-foreground 50 9% 76% · sidebar-accent 60 3% 17%.
Charts: clay 15 56% 52%, green 160 45% 38%, amber 38 80% 50%, blue 230 45% 55%, pink 330 45% 52%.
Status chips are TINTED (e.g. success = border-emerald-200 bg-emerald-50 text-emerald-700; dark: border-emerald-900/40
bg-emerald-950/40 text-emerald-400), never solid fills. Same recipe for amber (warning), blue (info), red (destructive).
Neutrals are always warm (hue 48–60°); never cool gray.

TYPE
Inter. Scale: page title 14px/600, body 14/22, dense UI 12–13px, chips 10px/700, stat values 20/600 tabular-nums.
Headings letter-spacing -0.021em. Weights 400/500/600 only. Optional serif (Iowan/Georgia) for large editorial
greetings only. Mono (JetBrains Mono/ui-monospace) for code. Root font-size = 16px × ui-scale × density-factor so
all rem values scale.

SHAPE & ELEVATION
--radius 0.625rem; cards/dialogs rounded-xl, buttons/inputs rounded-lg, badges/chips rounded-md, pills 999px.
1px hairline borders (border-border, inner dividers /60–/70). Shadows are warm-black rgb(31 30 29): soft
0 1px 2px/.04; card + 0 1px 3px/.06; md 0 4px 8px -2px/.08; float (dialogs/toasts) 0 8px 24px -6px/.12 + 1px ring/.04.

DENSITY
Controls: sm 30px / md 36px / lg 40px (compact 26/32/36). Row 36px, header 48px. Panel padding 1.25rem, gap 1.25rem.
Provide data-layout-style = compact | comfortable | spacious that swaps these CSS variables.

LAYOUT (desktop-first)
Full-height flex column, body overflow hidden, panels scroll internally.
1) TitleBar 38–40px, bg-sidebar, border-b: logo 18px · app name 12.5px/600 › current section 12.5px muted.
2) Activity rail 52px wide, bg-sidebar, border-r: icon-only 36×36 rounded-lg buttons, primary nav top, settings/help
   bottom; active = bg-sidebar-accent + 3×20px accent bar on the left edge; tooltip on the right.
3) Main: PageHeader h-14 px-5 border-b (title 14px/600 + 12px muted description left, actions right gap-2),
   then content px-5 py-5 or resizable split panes (react-resizable-panels). Optional secondary sidebar with 12px tree rows.
4) Tab strip (if multi-document): h-8, bg-muted/25, tabs text-xs max-w-[220px], active bg-background, hover
   bg-background/60, close ✕ on hover, dirty dot, 2px accent insertion bar when drag-reordering.
5) Settings: left nav + stacked "SettingsGroup" cards (rounded-xl border bg-card shadow-soft, max-w-3xl, space-y-6,
   rows separated by hairlines, label+description left / control right).

COMPONENTS
Button (cva): rounded-lg text-sm font-medium, gap-2, focus ring-2 ring-ring/40 offset-2, active:scale-[.98],
disabled opacity-50. default = bg-primary text-primary-foreground shadow-sm hover:bg-primary/90; outline = border
bg-background hover:bg-accent; ghost = hover:bg-accent; destructive; link. Sizes sm/md/lg/icon.
Input: rounded-lg border-input bg-background shadow-soft; focus = border-foreground/25 + ring-2 ring-ring/15 (quiet
neutral focus). Segmented Tabs: h-9 bg-muted rounded-lg p-1; active trigger bg-background shadow-sm.
Card: rounded-xl border bg-card shadow-soft; hover card = border-foreground/15 shadow-md. StatCard with 32px icon tile.
Dialog: overlay bg-black/40 backdrop-blur-sm; content max-w-lg p-6 gap-5 rounded-xl border bg-card shadow-float,
close icon top-right. Dropdown/context menus, tooltips (popover surface), switches, sliders (5px pill track filled
with primary, 16px thumb), skeletons, spinners, toasts bottom-right styled as cards. Empty states: 48px rounded-xl
icon tile, 15px/600 title, muted description max-w-sm, one CTA. Scrollbars: 10px, transparent track, pill thumb
muted-foreground/.28 → .5 on hover.

MOTION
fast 120ms / base 180ms / slow 280ms; ease cubic-bezier(0.22,1,0.36,1). Fade-in = opacity + 4px rise. Cross-fade colors
240ms on theme switch. Honor prefers-reduced-motion and a --motion-scale variable (0 disables).

UX RULES
- Light/dark/system with no flash (read localStorage before React mounts).
- Runtime theming via CSS variables only: accent picker (re-derive ring/sidebar-primary/chart-1; lighten +8–26 L in
  dark, auto-pick readable foreground), radius slider, UI scale 0.85–1.2, font choice, glass mode
  (backdrop-blur 18px, card alpha .72), high-contrast mode, density presets, import/export theme JSON.
- Keyboard-first (Enter/Esc, shortcuts, context menus), tooltips on every icon-only control.
- Confirm destructive actions and closing unsaved work; toast async results; ErrorBoundary per route.
- Terse, professional copy. Accent color appears on at most one primary action per view.
- Accessibility: visible focus rings, AA contrast, aria-labels on icon buttons, never rely on color alone.

DELIVERABLES
1) tailwind.config.js + globals.css with all tokens (light + dark + density + motion variables).
2) The UI primitives above as shadcn-style components.
3) The app shell (title bar, rail, page header, content).
4) The screens for: <LIST YOUR SCREENS>. Use realistic data, empty states, loading skeletons and error states.
```
