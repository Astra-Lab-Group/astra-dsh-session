# astra-dsh-session — session store with the rewind interface

Status: draft

## Scope

This document fixes the package's public surface at method granularity: what a
consumer may call, what the calls guarantee, and what they must never do. It does
not fix storage layout, event encodings, or projection internals — those are
upstream's and change with it.

## Upstream base

Forked from `@deepseek-ai/dsh-session` at upstream tag `dsh-v0.2.2-rc.3` and
renamed in place inside the harness monorepo. Everything upstream documents still
holds; this document states only what the fork adds or narrows.

Sync model: the fork is aligned to a chosen upstream commit when the distribution
is cut, not tracked continuously. Security fixes upstream publishes are carried
into a patch release of ours as soon as they are relevant.

## Added surface: `rewind`

```ts
rewind(sourceId: SessionId, fromSeq: number): SessionId
```

Rewind a live session to an inclusive event sequence and return the id of a NEW
session that continues from that point.

Guarantees:

- The source session is untouched: its log, surface and live status are unchanged.
- The child inherits the source's events through `fromSeq`, carries the
  inherited-cut marker, and closes turns left open at the cut as forked.
- The child's header records the source as its parent session and marks it as
  seeded, so lineage readers see the relationship without inspecting events.
- The call is the only public entry point for forking. The fork primitive itself
  stays private to the store: two consumers (the protocol host and the UI) must
  not each re-implement prefix selection and cut handling.

Failures:

- An unknown source id rejects.
- A sequence outside `0 .. lastEventSeq` rejects; a non-integer rejects.

## Not part of the surface

- No public `forkSession`. Consumers that need a copy use `rewind`; consumers that
  need a different seeding strategy open an upstream issue rather than growing a
  second public primitive here.
- No title inheritance policy. The child starts with its own header; naming is a
  consumer concern (the UI names the branch it created).

## Removal condition

Delete this fork's `rewind` when upstream ships an equivalent rewind operation on
the session service. Until then the method is the distribution's addition and its
tests are the contract.

## Layout

`src/` and `tests/` mirror the upstream package as vendored into the harness
monorepo; `docs/design/` carries this contract. The authoritative copy lives in
the harness monorepo (`packages/core/session`); this repository is its mirror for
readers who should not need the whole distribution.
