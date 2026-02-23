# `package.json` scripts (Cloudflare deploy model)

Copy these into the `"scripts"` section of your generated `package.json`.

Notes:
- `preview` runs a remote Cloudflare worker locally (`wrangler dev --remote`) using the **preview** bindings file.
- `deploy:staging` and `deploy:prod` build first, then deploy with the correct wrangler config.
- `XDG_CONFIG_HOME` and `HOME` are set to keep wrangler auth/cache inside the repo (avoids touching your real home directory).

```jsonc
{
  "scripts": {
    "dev": "nuxt dev",
    "build": "nuxt build",
    "preview": "pnpm build && XDG_CONFIG_HOME=$PWD/.xdg-config HOME=$PWD/.home npx wrangler dev --remote --config wrangler.staging.jsonc",
    "deploy:staging": "pnpm build && XDG_CONFIG_HOME=$PWD/.xdg-config HOME=$PWD/.home npx wrangler deploy --config wrangler.staging.jsonc",
    "deploy:prod": "pnpm build && XDG_CONFIG_HOME=$PWD/.xdg-config HOME=$PWD/.home npx wrangler deploy --config wrangler.jsonc",
    "postinstall": "nuxt prepare",
    "lint": "bash scripts/lint",
    "typecheck": "nuxt typecheck",
    "gate": "bash scripts/gate"
  }
}
```

Quality gate notes:
- `lint` / `gate` assume you copied in `eslint.config.mjs`, `scripts/lint`, and `scripts/gate` (see `setup/guides/quality-gates.md`).

Dependencies you typically need (install however you prefer):

- runtime: `@nuxthub/core`, `@nuxt/ui`, `@nuxt/fonts`, `@nuxtjs/supabase`, `@nuxtjs/color-mode`
- dev: `nuxt`, `wrangler`, `pnpm`
