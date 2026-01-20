## User Summary
Ticket: `T0001` (type: `ui`) — **Test Ticket**

Add a small, dev-only UI change that’s easy to verify end-to-end: a dismissible “Test Ticket” banner on the Home screen that persists dismissal in the browser.

## Worker Instructions
### Scope (do)
- Add a dev-only banner on `/` using Nuxt UI (e.g., `UAlert`) with a short message and a `Dismiss` action.
- Persist dismissal state in `localStorage` (key like `tracker:tickets:T0001:dismissed`).
- Ensure SSR/hydration safety (never read `localStorage` during SSR; gate with `import.meta.client` or equivalent).
- Keep styling within Nuxt UI props / existing tokens; don’t add new global CSS for this ticket.

### Out of scope (don’t)
- No API/backend work.
- No production-visible UI changes (banner must be dev-only).

### Acceptance criteria
- In dev, visiting `/` shows the banner by default.
- Clicking `Dismiss` hides the banner immediately and persists across reloads.
- Refreshing `/` does not re-show the banner once dismissed (until storage is cleared).
- In non-dev contexts (prod build / deployed), the banner never renders.
- No console errors/warnings related to hydration or accessing browser-only APIs on the server.

### Step plan
1. Find the Home page component and decide where the banner should render (top of main content).
2. Implement banner state + dismissal handler + `localStorage` persistence (client-only).
3. Confirm dev-only gating works (e.g., `import.meta.dev`).
4. Manually verify behaviors on desktop + mobile viewport sizes.
5. Check `dev_logs.log` for any new errors/warnings after the change.

### Commands to run
- `pnpm -s gate:ui T0001`
- (Optional) `pnpm -s gate`

### Playwright MCP verification checklist (manual, no tests required)
- Navigate to `/` and confirm the “Test Ticket” banner is visible in dev.
- Click `Dismiss` and confirm the banner disappears.
- Reload the page and confirm the banner remains hidden.
- Clear site storage for the app origin, reload `/`, and confirm the banner is visible again.
- Resize to a mobile viewport and confirm the banner does not obscure primary actions or cause layout jank.

Playwright tests are off by default; do not add/enable Playwright test files for this ticket unless explicitly requested.
