# hscli contributor guide

hscli runs on Hull’s TypeScript-capable QuickJS runtime. The manifest in `app.ts` defines host and filesystem grants. Read the API host from `HSCLI_API_HOST`; keep credential reads and configuration writes under Hull’s state capability. The shell launchers start external applications. Node.js APIs in a generated Pi extension or a test driver execute in a different runtime.

## Install and configure Nod for integration work

Use a separate PostgreSQL database, a new private data directory and a trusted stock checkout. With Node.js 24.21.0, Corepack and pnpm 10.34.5 available:

```sh
git clone https://github.com/n8n-io/nod.git
cd nod
git checkout --detach 7539e1834292a3eed78fd952db2e0104aadc30f2
corepack pnpm install --frozen-lockfile
corepack pnpm exec vite build
export HSCLI_NOD_DIR="$PWD"
```

Use the hscli binary being tested on PATH. Export the issued `HSCLI_API_HOST`, run `hscli login`, and export `DATABASE_URL` for the empty test database. For a fresh disposable profile:

```sh
umask 077
export NOD_DATA_ROOT="$(mktemp -d)" NOD_HOST=127.0.0.1 NODE_ENV=production
export NOD_AUTH_TOKEN="$(openssl rand -hex 32)" NOD_VAULT_KEY="$(openssl rand -base64 32)"
: "${DATABASE_URL:?export the test database connection string}"
eval "$(hscli shell-init)"
hscli config nod --quiet
hs-nod
```

For persistent use, store and restore the profile’s secrets as described in the [README](README.md#install-and-configure-stock-nod). Keep secrets out of logs, fixtures and shell traces. Reload shell-init once after upgrading from fixed configuration paths. Each launcher resolves its current state directory and uses the snapshot returned by config --print-dir. The launcher regenerates provider configuration from authenticated discovery and key status. Stock Nod performs its own discovery and chooses its own request budgets. Keep the model ID and token allowances out of product defaults. [Qualification record](integrations/nod/setup.md)

## Verification

Run `make from-source` to build with the repository’s pinned Hull and TypeScript checks, then `sh tests/smoke.sh ./hscli` to exercise the built binary. The streaming regression harness uses loopback and synthetic data. Use the repository’s [TypeScript adaptation of Hull’s js-audit](.claude/skills/js-audit/SKILL.md) when reviewing the application’s capability boundaries.
