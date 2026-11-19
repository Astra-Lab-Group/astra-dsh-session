# AGENTS.md — astra-dsh-session

## What this repository is

A mirror of the harness monorepo's `packages/core/session`, renamed to
`astra-dsh-session`. The authoritative copy is in the harness monorepo; changes
land there first and are mirrored here.

## Hard rules

1. **The public surface is `rewind` only.** The fork primitive stays private to
   the store. Do not export a second forking entry point.
2. **Never touch sealed material.** `.agents/notes/archived/**` in the harness
   carries content-hash seals; a rename or reformat breaks them.
3. **Upstream stays recognizable.** Keep upstream's structure and naming; deltas
   are marked and listed in `docs/design/main.md`.
4. **The contract moves with the code.** A behaviour change updates
   `docs/design/main.md` (and its `main.zh.md` pair) in the same change.
5. **No JS private fields in service methods.** Cordis proxies service instances,
   so `#private` members fail at call time; use TypeScript `private`.

## Commit and branch

Conventional commits, GPG-signed. Work on `development`; `main` receives merges
from it.
