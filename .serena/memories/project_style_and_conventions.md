# Tracker App – Style & Conventions

- Framework: Nuxt 4 with Vue 3 `<script setup>` and TypeScript; components are auto-imported via Nuxt.
- Styling: design tokens (colors, fonts, radii, spacing) live only in `app/assets/css/main.css` under the `@theme` block.
- Global component styles: overrides in `app.config.ts` under the `ui` key (buttons, cards, tabs, alerts, etc.).
- One-off styling: prefer Nuxt UI props (`class`, `ui` prop) or slot classes rather than adding new CSS; only use `main.css` for shell/layout utilities.
- Code style: concise, modular, single-responsibility composables and components; use Nuxt composables patterns (e.g. `useXyz`) and inline template logic over heavy class hierarchies.
- Logging: keep logging minimal; only critical errors and a few important checkpoints. No noisy console logs.
- Naming: domain concepts now use **Journal** (replacing Diary) consistently in routes, composables, and UI labels, while DB column names may still use `diary_entry`.
