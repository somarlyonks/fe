# @somarlyonks/pi-link-deps

Symlink the `@earendil-works/*` and `typebox` packages from a local [managed Pi install](https://pi.dev)
into a repo's `node_modules`, so TypeScript, editors, and eslint resolve exactly the API
version the installed Pi runs.

Pi aliases these packages at runtime, so the links are **dev-tooling only** — nothing is
shipped, and a repo without a local Pi install still runs fine.

## Install

```sh
yarn add -D @somarlyonks/pi-link-deps
```

## Usage

Wire it as a `postinstall` so `npm`/`yarn install` refreshes the links automatically and
tracks `pi update` without editing dependencies:

```json
{
    "scripts": {
        "postinstall": "pi-link-deps"
    }
}
```

Or run it directly:

```sh
pi-link-deps                  # links into $INIT_CWD (or cwd)
pi-link-deps --dir ./some-pkg # links into ./some-pkg
pi-link-deps --strict         # exit non-zero when linking is skipped
```

## Options

| Flag | Description |
| --- | --- |
| `-d, --dir <path>` | Target repo. Defaults to `$INIT_CWD`, then `cwd`. |
| `-r, --root <path>` | Pi install root. Defaults to `$PI_MANAGED_INSTALL_ROOT`, then `~/.pi/agent/install`. |
| `-q, --quiet` | Only print warnings and errors. |
| `--strict` | Exit non-zero when linking is skipped. |
| `-h, --help` | Show help. |
| `-v, --version` | Show the package version. |

## How it finds Pi

1. `$PI_MANAGED_INSTALL_ROOT` (Pi exports it to child processes), else `~/.pi/agent/install`.
2. The active release from `<root>/current-version`, falling back to the greatest `<root>/releases/*`.
3. Symlinks every package in `<release>/node_modules/@earendil-works` into `<target>/node_modules/@earendil-works`, and symlinks `<release>/node_modules/typebox` into `<target>/node_modules/typebox` unless a real (non-symlink) `typebox` install already exists there.

## API

```js
import {linkPiDeps} from '@somarlyonks/pi-link-deps'

const result = linkPiDeps({target: process.cwd()})
// {ok: true, version: '1.1.0', linked: ['pi-tui', ..., 'typebox'], skipped: [], scopeDir: '.../node_modules/@earendil-works'}
```
