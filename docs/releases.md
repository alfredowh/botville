# Releases

## Policy: a version is a complete package

- Every release `vX.Y.Z` is a working, end-to-end product: deployed page, git tag, GitHub release, changelog entry.
- Only features that are wired into the full pipeline and tested ship in `src/`. Experiments stay in `lab/` (not built, not shipped) or as a file in `ideas/`.
- No dead code and no flags for unfinished work in a release.
- Numbers in the README for a release come from `docs/results/benchmark-vX.Y.Z.*`, produced by `npm run bench` on the tagged code.

## Versioning

- `0.x`: minor = new user-visible capability, patch = fixes.
- Bump `version` in `package.json` together with the changelog entry.

## Checklist

1. `npm ci && npm run lint && npm run typecheck && npm test && npm run build`
2. Open the app (`npm run preview`) and walk through: command the G1, interrupt it, switch furniture robot-friendly, cameras (Home, Follow, Eyes), Teleop (keyboard pick-up ends "done", Esc returns), build mode place/move/delete, share link.
3. `npm run bench` and update the README headline if results changed.
4. Update `CHANGELOG.md` (`## [X.Y.Z] - YYYY-MM-DD`) and `package.json` version.
5. Commit, then `git tag vX.Y.Z && git push && git push --tags`.
6. The `Release` workflow deploys GitHub Pages and creates the GitHub release from the changelog entry.
