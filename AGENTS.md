# AGENTS.md — @astra-lab-group/astra-dsh-session

## Scope

Session state for the Astra harness: canonical envelopes, sequence ranges,
forks, repair, and the surface projection, published as
`@astra-lab-group/astra-dsh-session`.

Out of scope, deliberately: persistence backends, projection policy and the
compaction/rewind strategies that consume this state. Those live in the
packages that depend on it.

## Working style

- `npm test` runs the suite; `npm run build` compiles; `npm run typecheck`
  checks without emitting. All three run in CI before a merge.
- Changes go to `development`. `main` takes pull requests only; a release is
  a tag on `main` whose version matches `package.json`.
- `locale/*.json` ships with the package — new strings need all eight
  languages, and `README.md` / `README.zh.md` stay paired
  (`python3 scripts/check-pairing.py --write` records a restructure).
