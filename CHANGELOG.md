# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Dev toolchain moved to TypeScript 7, tsup 9, `@elizaos/core` 2 and `@types/node` 26.
- `@elizaos/core` peer range widened to `^1.0.0 || ^2.0.0`; the plugin typechecks and its tests pass against core 2.
- Declarations are now emitted by `tsc` (`tsconfig.build.json`) next to the tsup ESM bundle, because tsup 9 cannot generate declarations with TypeScript 7 (TS 7 ships no compiler API). Relative imports carry explicit `.js` extensions so the emitted `.d.ts` files resolve under `nodenext` as well as `bundler`.
- Added `npm run typecheck`.

### Removed

- The empty `routes: []` entry on the plugin object; `@elizaos/core` 2 no longer has a `routes` field on `Plugin`, and it was optional and unused under core 1.

## [1.0.0] - 2026-02-11

### Added

- Initial release
