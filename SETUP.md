# Set up All My Days locally

Release draft for developers who want to build and test the source. Use Node.js 24 and pnpm 10.12.1, the version in `package.json`.

## Install and prepare

Run these commands from the repository root.

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
```

Keep lifecycle scripts enabled. The install runs `postinstall`, which calls Nuxt prepare. It creates the root `.nuxt` config and aliases the tests and mobile build use.

If you copied a trusted local package installation for offline work, verify its lockfile and run the same preparation step.

```sh
cmp pnpm-lock.yaml node_modules/.pnpm/lock.yaml
pnpm run postinstall
```

A fresh offline install needs all locked packages in your local pnpm store.

## Run the local checks

```sh
pnpm -s test:security-privacy
pnpm -s test:web-billing
pnpm -s test:media-upload
pnpm -s build
```

The build checks compilation. To generate a local mobile web shell with a fictional API origin, run this command. Use the production wrapper in [Source and release instructions](docs/source-release.md) for a release shell.

```sh
NUXT_PUBLIC_MOBILE_API_ORIGIN=https://backend.example.invalid pnpm -s mobile:generate
```

The application uses separate services for authentication, storage and payments. Use `pnpm -s release:config` to check a qualified release configuration. The checked-in production placeholders fail that check. Native packaging needs the matching platform tools, an approved HTTPS API origin and public authentication inputs. See [Source and release instructions](docs/source-release.md) for the release boundary.
