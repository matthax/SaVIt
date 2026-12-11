[Savit](../README.md) › [Docs](README.md) › Development

# Development

```powershell
npm test
```

runs the engine tests on synthetic saves (and on your real saves, read only, when it finds them), the money tests, the
self-test and the link check. `test/selftest.mjs`, `test/edits.mjs` and `test/vault.mjs` take a folder of saves and
only read it. Tests that need Save Garage's private reference saves, or a save in a state yours aren't in, are skipped
and say why: [Skipped tests](SKIPPED-TESTS.md) lists them by reason, and `npm run test:skips` makes that list again from
the saves on your computer.

- `lib/` is the app: the save format (`codec.mjs`, `lz4.mjs`, `jsav.mjs`), the vault, the server.
- `lib/sg/` is Save Garage's engine in JavaScript, one module per Python module with the same names, so the two can be
  read side by side. [lib/sg/PORTING.md](../lib/sg/PORTING.md) has the conventions. `data/sg/` holds its data tables,
  converted from the Python by `scripts/pydata.mjs`.
- `public/` is the page: plain HTML, CSS and JavaScript, no build step. `m3d.js` is View in 3D (the dialog and the
  buttons), `viewer3d.js` and `garage3d.js` the viewer and the car reader it loads only once 3D views is on, and
  `vendor/` three.js and the meshopt decoder, unmodified, with their hashes in `vendor/README.md` (checked by
  `test/sg/vendor.test.mjs`).
- `public/edit.js` is the Edit tab and the controls every area in `public/areas/` builds with (`K.panel`, `K.check`,
  `K.select`, `K.num`, `K.pick`). Explanations go in tooltips: pass `help` to a panel or control, or use `tip()` and
  `brief()` from `app.js`, and keep on the page only the warnings someone needs before they apply. An area marked
  `fold: true` in `AREAS` folds its panels to their title rows.

How to propose a change: [CONTRIBUTING.md](../CONTRIBUTING.md).

## Pictures

- **Screenshots.** Run a second copy on a copy of your saves (`node server.mjs --port 5179 --saves <copy> --data <scratch>`),
  then `node scripts/shots.mjs http://localhost:5179 docs/screenshots`. It drives Edge or Chrome headless (or the browser
  in `SAVIT_BROWSER`) at 1440×900 and writes the README's pictures. It queues and cancels one money edit; nothing is
  written to the saves.
- **Demos.** With the same second copy running, `node scripts/demos.mjs http://localhost:5179 docs/demos` records the
  README's GIFs at 1280×800: it plays each scene with a drawn cursor and encodes it with `scripts/gif.mjs` (no
  dependencies: one palette for the whole GIF, and each frame holds only what changed). The edit scene applies a money
  change and undoes it, so it writes two versions of that slot: never point it at your own saves. Name scenes after the
  folder to record only those (`timeline`, `edit`, `wardrobe`, `garage`); `SAVIT_FRAMES=<folder>` keeps every frame.
- **The banner and badges.** `node scripts/art.mjs` draws `docs/img/badges/*.svg` (and the older `docs/img/banner.svg`)
  in the app's colours.
- **The painted pictures.** `node scripts/hero.mjs [hero|showcase|social]` lays out the README's banner
  (`docs/img/hero.jpg`), the overview in a window over the coast (`docs/img/showcase.jpg`) and the social card
  (`docs/img/social.jpg`) as pages and captures them, over the painted art in `docs/img/art` and the overview
  screenshot. Retake the screenshots first, then run it. How the art was made, with its prompts:
  [docs/img/art/README.md](img/art/README.md). Real UI is always a screenshot, never painted.
- **Links.** `node scripts/check_links.mjs` checks every relative link and picture in the Markdown files, headings
  included. `npm test` runs it.

## Releases

`node scripts/release.mjs 0.6.0` checks the tree is clean and CHANGELOG.md has a section for the version, sets it in
package.json, runs the tests, commits and tags (`--trailer "Key: value"` adds a trailer to the commit). Pushing the tag
(`git push origin main v0.6.0`) runs the release workflow, which builds `savit.exe` with Node 26, smoke-tests it, and
publishes it with the Node zip, checksums and the changelog section. `npm run build:exe` builds the exe locally (Node
26.9 or newer).
