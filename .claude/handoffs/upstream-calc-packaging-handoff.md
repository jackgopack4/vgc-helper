# Handoff: upstream PR to fix `@smogon/calc` packaging

Written 2026-12-31. This is a brief for a new session, not an implementer report.

## Goal

A pull request to [smogon/damage-calc](https://github.com/smogon/damage-calc) so that the published npm package includes its license and README, and stops including a copy of itself.

## Rules

- **Do not fork, push, or open an issue or PR until the user says so.** A fork and a PR are public and carry their name. Stop after the local branch and the draft text, and show both.
- Work in a new clone outside this repository. Change nothing in `vgc-helper`.
- Commit with the noreply author that this repository's commits use (`git log -1 --format='%an <%ae>'` here), and the attribution lines your session gives.
- Put no personal details in the PR text.

## The problem

In `@smogon/calc` 0.12.0, the latest on npm (published 2026-09-18):

1. **No license or README.** `calc/LICENSE` and `calc/README.md` are symlinks to `../LICENSE` and `../README.md`, and `npm pack` leaves symlinks out. The project is MIT, which requires the notice with copies.
2. **A copy of itself.** The tarball (1,123,683 bytes) contains `package/smogon-calc-0.12.0.tgz` (561,082 bytes). `calc/package.json` has no `files` field and `calc/` has no `.npmignore`, so whatever is in the folder gets packed. A leftover `npm pack` output is the likely cause.

This does not mean the repository lacks a license. It has one; the package drops it.

## The fix (tested on master `1c8d037`)

1. Replace the two symlinks with real copies of the root files.
2. Add `"files": ["dist", "src"]` to `calc/package.json`. npm adds `package.json`, `LICENSE` and `README.md` itself.

`src` stays because the source maps point at it.

Result, compared with the published tarball:

| | |
| --- | --- |
| Added | `LICENSE`, `README.md` |
| Removed | `smogon-calc-0.12.0.tgz`, `.eslintignore`, `.eslintrc`, `bundle`, `jest.config.js`, `tsconfig.json` |
| Everything under `dist/` and `src/` | unchanged, including both `production.min.js` files |
| Packed size | 1,123,683 → 566,179 bytes |

The removed `bundle` and `tsconfig.json` cannot work from the published package anyway: they need `../bundler` and `../tsconfig.json`, which it does not contain.

### Alternatives that do not work, or are worse

- **Only adding `files`:** still no license or README, because they are still symlinks.
- **A `prepack` script that runs `cp ../LICENSE LICENSE`:** fails, because `cp` sees one file ("identical"). It would have to delete the symlink first, which leaves the maintainer's tree modified after every publish.

The cost of real copies is that they can drift from the root files. Say so in the PR, and offer the `prepack` version if the maintainers prefer it.

## Steps

Check first that this is still needed:

- `npm view @smogon/calc version`, and look inside the latest tarball.
- Master has moved past `1c8d037`: `git log 1c8d037.. -- calc/package.json calc/LICENSE calc/README.md`.
- Search open and merged PRs and issues for `LICENSE`, `symlink`, `files`, `npm package`. None existed on 2026-12-31.

Then:

```sh
git clone https://github.com/smogon/damage-calc.git
cd damage-calc
npm install --ignore-scripts
cd calc
npm install --ignore-scripts
npm run compile
npm run bundle
git checkout -b calc-package-contents
rm LICENSE README.md
cp ../LICENSE ../README.md .
# add the "files" field to package.json
npm pack --dry-run --ignore-scripts
npx jest
npm run lint
```

## Gotchas

- `npm run bundle` needs the **root** install as well. Without it, it fails with `MODULE_NOT_FOUND` from `bundler.js`.
- The installs modify the root `package-lock.json`. Do not commit it. The commit holds exactly `calc/LICENSE`, `calc/README.md` and `calc/package.json`.
- `git status` shows the two replaced symlinks as type changes (`T`). That is expected.
- Releases are a manual `npm publish` by a maintainer. CI ([test.yml](https://github.com/smogon/damage-calc/blob/master/.github/workflows/test.yml)) tests PRs on Node 18 and publishes only the website.
- There is no `CONTRIBUTING.md`. Recent titles are short and plain, sometimes with an area prefix (`UI: …`).

## Done when

- `npm pack --dry-run` lists `LICENSE`, `README.md`, `dist/index.js`, `dist/index.d.ts` and `dist/production.min.js`, and no `.tgz`.
- The packed tarball installs into an empty project and `calculate` returns a result.
- `npm test` at the root passes, which is what CI runs.

Already seen on 2026-12-31, on Node 25: jest 380 passed and 2 skipped, the `calc` lint passed, and the packed tarball installed and calculated. **The root `npm test` and Node 18 were not run.**

## Draft PR

**Title:** Include LICENSE and README in the @smogon/calc npm package

**Body:**

> `@smogon/calc` 0.12.0 on npm has no LICENSE or README: `calc/LICENSE` and `calc/README.md` are symlinks, which `npm pack` leaves out. The tarball also contains an earlier `smogon-calc-0.12.0.tgz`, about half its size.
>
> This PR replaces the symlinks with copies of the root files, and adds `"files": ["dist", "src"]` so stray files cannot be packed.
>
> Compared with 0.12.0, the package gains LICENSE and README, and loses the nested tarball and the dev-only config files. `dist/` and `src/` are unchanged. Packed size goes from about 1.1 MB to 0.57 MB.
>
> The copies could drift from the root files. If you would rather keep the symlinks, I can switch to a `prepack` script.
>
> 🤖 Generated with [Claude Code](https://claude.com/claude-code)

Update the numbers if master has moved.

## Out of scope

Found in the same check, and separate from this PR:

- `pkmn/ps`: `@pkmn/sets`, `dex`, `data` and `protocol` ship without a license file, apparently for the same symlink reason.
- Last Respects power does not scale in the calc: [PR 804](https://github.com/smogon/damage-calc/pull/804) is open with conflicts.
- `overrides: {types: ['Water']}` on a dual type keeps the second type.
