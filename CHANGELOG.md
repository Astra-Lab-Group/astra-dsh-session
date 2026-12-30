# Changelog

All notable changes to this package are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0-alpha.7] — 2026-12-15

### Fixed

- The `upstream.compat` declaration names the whole tested window again:
  `>=0.2.2-rc.3 <=0.2.2-rc.5`. The alpha.6 publish carried the ceiling as
  `0.2.2-rc.3` because the dependency-edge pin rewrote the field in passing.

## [0.1.0-alpha.6] — 2026-12-15

### Fixed

- The upstream dependency edges return to the harness base release
  `0.2.2-rc.3`. The alpha.5 edges pointed at `0.2.2-rc.5`, outside the
  compatibility window the package declares, so a harness pinned to
  `0.2.2-rc.3` refused to mount it.

## [0.1.0-alpha.5] — 2026-12-14

### Added

- The model-facing rewind tool ships with the session package: mount
  `@astra-lab-group/astra-dsh-session/rewind` to register `session_rewind` and its prompt
  section. `ctx.sessions.rewind(sourceId, seq)` forks a live session at an
  inclusive event sequence and returns the new branch id.

## [0.1.0-alpha.2] — 2026-12-11

### Added

- The repository variable `SUBSTITUTE_URLS` override for CI: the substitute
  order now leads with the official servers (measured: sjtug first killed
  long installs on GitHub-hosted runners with a mid-transfer TLS failure).

## [0.1.0-alpha.1] — 2026-12-11

### Added

- First standalone release: the session state package extracted from the
  astra-harness tree — canonical envelopes, sequence ranges, forks, repair,
  surface projection, and the eight-language locale set.
