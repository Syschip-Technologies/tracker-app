# Setup Notes (Infra)

## Wrangler config alignment (prod + preview)

This repo keeps two Wrangler configs:

- `wrangler.jsonc` → production worker (`tracker-app`)
- `wrangler.staging.jsonc` → preview worker (`tracker-app-preview`)

To avoid accidental drift (wrong entrypoint paths, missing bindings, etc.), run:

```bash
node tools/check-wrangler-alignment.mjs
```

To confirm both branches keep the same structure before you merge/release:

```bash
node tools/check-wrangler-alignment.mjs --compare-branches dev main
```

**DoD (green signal):** the script prints `OK:` lines and exits `0`.

