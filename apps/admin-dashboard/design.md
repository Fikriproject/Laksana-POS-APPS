# Design: Laksana Cloud POS

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.

## System
- Genre: modern-minimal
- Shape of the first page: app screen (multi-tenant POS workspace: Login, POS Terminal, Daily Settlement, Products, Inventory, Reports, Barcodes, Printer Settings, Updates)
- Theme: Dusk (dealt 1/3, seed `multi-tenant-cloud-pos-cashier-0a63·995c2046·2026-12-11·r0`)
- Axes: dark/grotesk-sans/cool · posture: committed · modes: light+dark

## Tokens
`src/tokens.css` is the source of truth. Light mode uses warm bone wells (`oklch(95.5% 0.008 75)`) with deep slate ink and accessible periwinkle accent; dark mode uses Dusk slate (`oklch(17.5% 0.014 268)`) with bone ink (`oklch(96% 0.006 75)`), periwinkle primary signal, and apricot pending/waiting signal.
- Display face: `"Wix Madefor Display", ui-sans-serif, system-ui, sans-serif` (500 weight, `-0.022em` tracking)
- Body face: `"Wix Madefor Text", ui-sans-serif, system-ui, sans-serif` (400/500 weight, `tabular-nums` via `.num`)
- Radii: `--radius-card: 14px`, `--radius-inner: 10px`, `--radius-pill: 999px`, `--rule-hair: 1px`

## Controls
- Primary: `--color-accent` fill under `--color-accent-ink`, `--radius-inner`, 36 to 44px app height, instant `--color-focus` outline ring
- Secondary: transparent or `--color-paper-3` with 1px `--color-rule` border, `--color-ink` label, identical height and radius
- Labels: body face (`--text-sm` / `--text-xs`), sentence case, untracked (no uppercase tracked caps)
- Motion: calm, `transition-colors` / `transition-transform` only, full `prefers-reduced-motion` support

## Exports
`src/tokens.css`, `src/base.css`, and `tailwind.config.js` semantic utility tokens (`paper`, `paper-2`, `paper-3`, `ink`, `ink-2`, `muted`, `rule`, `primary`, `apricot`, `success`, `danger`).
