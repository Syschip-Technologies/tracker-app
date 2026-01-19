# Bug Report: UI Clicks Not Working (Nuxt 4.2.2 dev) — 2026-01-19

## Summary
In the browser, the app renders HTML, but **client-side interactivity is largely broken** (click handlers don’t update UI). Example: on `/login`, clicking the **Sign up** tab does not switch the form UI; clicking **Load Demo** does not navigate.

This appears to be caused by **client runtime import errors** (module interop/resolution issues) that prevent Nuxt/Vue from properly hydrating/mounting the app on the client.

## Severity / Impact
- **Severity:** Critical (core UX blocked)
- **Impact:** Users cannot interact with the app (tabs, buttons, etc.). Navigation may appear “stuck” even though the server renders.

## Environment
- Repo: `tracker-app`
- Nuxt: `4.2.2`
- Vite: `7.3.1` (per dev logs)
- Vue: `3.5.22` (per dev logs)
- Package manager: `pnpm`
- Auth module: `@nuxtjs/supabase`

## Reproduction (deterministic)
1. Open `http://localhost:3000/login`
2. Click `Sign up`
3. Expected: signup form shows.
4. Actual: UI remains on login form; click appears to do nothing.

Secondary repro:
1. Open `http://localhost:3000/app` (redirects to `/login` via auth middleware if not authed)
2. Click `Load Demo`
3. Expected: starts demo session and navigates to `/app/journal?demo=1`
4. Actual: no navigation (page remains unchanged).

## Observations
### Symptom indicates hydration failure
- The page content is visible (SSR output), but reactive state changes and event handlers do not take effect.
- This strongly suggests the client app fails to fully mount/hydrate due to runtime JS errors.

### Playwright confirmation
- Playwright navigation works, but UI interactions (e.g. clicking the Sign up tab) do not update the DOM.
- Browser console shows unhandled exceptions (see below) during/after page load.

## Console Errors (browser)
Repeated unhandled runtime errors observed during `/login` load:

### 1) Supabase PostgREST module interop error
```
The requested module '/_nuxt/@fs/.../@supabase/postgrest-js/dist/cjs/index.js?...'
does not provide an export named 'default'
```

Other variants seen during iterative attempts:
```
exports is not defined
Invalid or unexpected token
... does not provide an export named 'PostgrestBuilder'
```

### 2) cookie module export mismatch
```
The requested module '/_nuxt/@fs/.../cookie/dist/index.js?...'
does not provide an export named 'parse'
```

## Dev Log Notes (`dev_logs.log`)
- Nuxt/Vite restart loops occurred while changing `nuxt.config.ts`.
- There was a transient config crash:
  - `ERROR Cannot restart nuxt: No "exports" main defined in .../node_modules/@nuxtjs/supabase/package.json`
  - Root cause: using `require.resolve('@nuxtjs/supabase')` from an ESM config context + Node resolution rules; it was later avoided by not resolving the module that way.

## Root Cause Hypothesis (most likely)
### High confidence
The client bundle is failing due to **ESM/CJS interop + pnpm transitive dependency resolution** around Supabase dependencies:
- `@nuxtjs/supabase` → `@supabase/supabase-js` → `@supabase/postgrest-js`
- `@supabase/postgrest-js` exposes a **CJS main** at `dist/cjs/index.js` and an **ESM wrapper** at `dist/esm/wrapper.mjs`.
- In dev, Vite serves files via `/_nuxt/@fs/...` and appears to be loading the **CJS entry directly in the browser**, which fails:
  - either because a default export is expected but not present under strict ESM evaluation, or
  - because raw CJS (`exports`) is evaluated as ESM.
- Similarly, `cookie` is CJS and may be imported as ESM in the browser in dev, causing named export failures (`parse`).

When these exceptions occur early, Nuxt cannot complete client boot/hydration, so the UI remains static.

## Attempted Fixes (and outcomes)
### A) Add `credentials: 'include'` to demo start/exit fetches
- Files:
  - `app/pages/login.vue` (`tryDemo()`)
  - `app/composables/useDemoMode.ts` (`exitDemo()`)
- Outcome: Correct for cookie-setting robustness, **but unrelated** to the broader “clicks do nothing” issue.

### B) Vite dependency optimization tweaks (`optimizeDeps`)
- Added/adjusted `vite.optimizeDeps.include` / `needsInterop` / `force` for various combos.
- Outcome: **Did not resolve**. The browser still loaded `/_nuxt/@fs/.../postgrest-js/dist/cjs/index.js` and threw.

### C) Vite transform/patch attempts in `nuxt.config.ts`
Tried rewriting `@supabase/postgrest-js/dist/esm/wrapper.mjs` at build time to avoid default importing the CJS file.
- Outcome: partial changes led to different errors (`Invalid token`, missing named exports, etc.), and did not eliminate the underlying issue that CJS was being served/evaluated as ESM in the browser.

### D) Alias `cookie` → `cookie-es`
- Outcome: Did not consistently apply; browser still requested `cookie/dist/index.js` from the pnpm store.

### E) Rollup commonjs plugin injection (dev)
- Outcome: Ineffective for the served `@fs` paths; error persisted.

## What Changed / Why This Surfaced Now
The issue became obvious after the Nuxt upgrade to `4.2.2` (and Vite 7). Vite 7 is stricter about:
- CJS/ESM interop,
- resolving default exports from CJS,
- and may change how dependencies are prebundled/served in dev.

Under pnpm, transitive deps are nested in the store; if Nuxt/Vite expects certain deps to be hoisted or resolvable from project root, dev-time `@fs` serving can surface these module format mismatches.

## Proposed Next Steps (to actually fix)
1. **Establish the canonical fix path**:
   - Option 1: pin/adjust Supabase packages to versions known to work with Vite 7 + Nuxt 4.
   - Option 2: pin Vite to a version known to work with current Supabase stack (if acceptable).
   - Option 3: configure Vite/Nuxt to always use the ESM wrapper of PostgREST and ensure cookie parsing lib is ESM-safe (or bundled properly).
2. Add a minimal Playwright “smoke” assertion:
   - Visit `/login`
   - Click `Sign up`
   - Assert a signup-only field appears (or that the submit label changes)
   - This prevents regressions.
3. Once hydration is restored, re-validate “Load Demo” and general click handlers.

## Current Status
- **Resolved** after Step 1 + Step 2 below (details at the end of this section).

## Resolution Plan (execute in descending order)
Each step is **attempted**, then validated with the same smoke test.

### Smoke test (pass criteria)
1. Load `http://localhost:3000/login`
2. Click the `Sign up` tab
3. **Pass** if the UI changes to signup, e.g. the label `Confirm Password` appears and the submit button reads `Create account`.
4. Also confirm the browser console has **no unhandled exceptions** during load.

### Step 1 — Upgrade Supabase stack (preferred)
Goal: bring in versions that are compatible with Nuxt 4 + Vite 7 ESM/CJS expectations.
- Upgrade `@nuxtjs/supabase` to the latest patch/minor.
- Force/override `@supabase/supabase-js` and `@supabase/postgrest-js` to latest stable versions.
- Run install, restart dev server if required, re-run smoke test.

### Step 2 — Force correct dev pre-bundling / interop (fallback)
If Step 1 fails, adjust Vite config to ensure Supabase’s transitive deps are pre-bundled correctly in dev:
- Add `vite.optimizeDeps.include` for the specific packages/entries being served via `/_nuxt/@fs/...`.
- Prefer solutions that do not rely on patching node_modules source.

### Step 3 — Temporary downgrade Vite / Nuxt builder (last resort)
If Step 1 and 2 fail, temporarily pin Vite (and/or Nuxt builder) to a version known to work with this Supabase stack, then re-test.

## Resolution (what fixed it)
### What was applied
1. **Upgraded Supabase stack**:
   - `@nuxtjs/supabase` → `2.0.3`
   - Forced via overrides:
     - `@supabase/supabase-js` → `2.90.1`
     - `@supabase/postgrest-js` → `2.90.1`
2. **Fixed `cookie` CJS-in-browser interop**:
   - Vite plugin rewrites `cookie/dist/index.js` to re-export `parse`/`serialize` from `cookie-es`.

### Verification (Playwright)
- `/login` → clicking `Sign up` now updates the UI (shows `Confirm Password` + `Create account`).
- `/login` → clicking `Load Demo` calls `POST /api/demo/start` (200) and navigates to `/app/journal?demo=1`.


----

Resolution Approach (attempt in order):

Your symptoms (“SSR renders, but clicks do nothing”) match a very specific failure mode: **client hydration never starts because the browser hits early runtime ESM/CJS import errors** (exactly like your `postgrest-js … does not provide an export named 'default'` and `cookie … does not provide an export named 'parse'`). This is a known Nuxt 4.2 + Vite + Supabase stack edge. ([GitHub][1])

## 1) Most likely: disable the Vite Environment API opt-in (or remove compatibilityVersion=5), then hard-reset + dedupe

This bug most commonly appears when **`experimental.viteEnvironmentApi: true`** is enabled (or you’ve opted into Nuxt v5 “future” behavior), because the plugin/config application order changes and you can end up **serving CJS to the browser**. ([Nuxt][2])

Do this first because it fixes the root cause instead of papering over imports:

1. In `nuxt.config.ts`, remove/disable:

```ts
export default defineNuxtConfig({
  experimental: {
    viteEnvironmentApi: false, // or remove the whole block if you added it
  },
  // and if you set it:
  future: {
    compatibilityVersion: 4, // not 5
  },
})
```

2. Hard reset + Nuxt dedupe (Nuxt explicitly recommends this on upgrades): ([GitHub][3])

* delete `node_modules`, `.nuxt`, and Vite cache (often in `node_modules/.vite`)
* run `npx nuxt upgrade --dedupe`
* reinstall (`pnpm install`) and run dev again

If this works, stop here. It’s the cleanest resolution.

## 2) Next: force Vite to prebundle/interop the exact offenders (and stop “CJS to browser” leakage)

When the bug persists, the pragmatic fix is **forcing Vite to treat `@supabase/postgrest-js` and `cookie` as deps that must be optimized** (prebundled into ESM), plus optionally aliasing PostgREST to its ESM wrapper.

Try this minimal config:

```ts
export default defineNuxtConfig({
  vite: {
    resolve: {
      alias: {
        // Force ESM wrapper instead of dist/cjs
        '@supabase/postgrest-js': '@supabase/postgrest-js/dist/esm/wrapper.mjs',
      },
    },
    optimizeDeps: {
      include: ['@supabase/postgrest-js', 'cookie'],
      needsInterop: ['@supabase/postgrest-js', 'cookie'],
    },
  },
})
```

Why this is likely: the exact failing path you reported is Vite serving `dist/cjs/index.js` via `/_nuxt/@fs/...` which the browser can’t execute as ESM. ([GitHub][4])

## 3) If still broken: pnpm/dep workaround that’s repeatedly reported to unblock teams

Two common escape hatches:

**A. Pin/override `cookie` to a version that avoids the named-export break in Nuxt+Supabase contexts.** A widely shared workaround is overriding to `cookie@0.7.2`. ([GitHub][5])
With pnpm:

```json
// package.json
{
  "pnpm": {
    "overrides": {
      "cookie": "0.7.2"
    }
  }
}
```

**B. Hoist the problematic deps (or temporarily switch package manager).** These issues disproportionately reproduce under pnpm’s nested store paths (your own logs show pnpm + Supabase). ([GitHub][1])
Quickest test: run the same repo with npm once. If it magically works, you’ve confirmed it’s pnpm-resolution/serving related, and you can decide whether to (i) keep npm, or (ii) tweak pnpm hoisting (`node-linker=hoisted` / `public-hoist-pattern`) for the specific packages.

If you do only one thing: **Strategy #1** (turn off Vite Environment API opt-in + `nuxt upgrade --dedupe` + clean caches) is the highest-probability fix with the lowest long-term maintenance cost. ([Nuxt][2])

[1]: https://github.com/nuxt/nuxt/issues/33582 "Nuxt 4.20 delivers CommonJS builds to browser · Issue #33582 · nuxt/nuxt · GitHub"
[2]: https://nuxt.com/blog/v4-2?utm_source=chatgpt.com "Nuxt 4.2 · Nuxt Blog"
[3]: https://github.com/nuxt/nuxt/releases "Releases · nuxt/nuxt · GitHub"
[4]: https://github.com/supabase/supabase-js/issues/1804 "@supabase/postgrest-js CJS build delivered to browser causes \"doesn't provide an export named 'default'\" · Issue #1804 · supabase/supabase-js · GitHub"
[5]: https://github.com/nuxt-modules/prismic/issues/228 "Nuxt Prismic + Nuxt Supabase lead to cookie lib error due to slice-machine-ui · Issue #228 · nuxt-modules/prismic · GitHub"
