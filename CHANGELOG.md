# Changelog

SaVIt's versions, newest first. Each release on GitHub carries its section of this file.

## 0.9.2

- **Updates without a stale server.** When SaVIt runs from the Node zip or a clone, updating the files left a
  background copy running the old version under the new page, so parts of it failed: the Money area said "no route"
  and the Wardrobe wouldn't switch to Jason. The server now notices newer files on disk, and the top bar shows
  **Updated to x.y.z: restart**. One click restarts it into the new version with the same options, and the page
  reloads when it's back. The exe holds its own files, so it can't get out of step.

## 0.9.1

The name is written **SaVIt** now, with the VI in capitals, in the app, its exports, the docs and the release files
(`SaVIt-0.9.1-windows-x64.exe`, `SaVIt-0.9.1-node.zip`). Nothing else changes: the exe is still `savit.exe`, the
address and the vault are where they were, and a start-at-sign-in shortcut made by an older version keeps working.

- **A painted README.** A banner and the overview in a window over a night coast, painted with image generation from
  our own brief (no game art), with the real UI and real text over them. `scripts/hero.mjs` rebuilds them, and
  `docs/img/art/README.md` holds the prompts. The screenshots and demos are retaken with the new name.
- **Money cards** are a little wider, so the wallets and the stash fill the row and a card's name stays on one line
  with its (i) when it is marked Experimental.

## 0.9.0

A calmer Edit tab, from a review of the UI: less text in the way, long areas folded, and a cleaner 3D view.

- **Help in tooltips.** The long explanations under titles, options and items moved into an (i) beside them: point
  at it, focus it or click it to read it, and screen readers read it as the control's description. Warnings that
  matter before you apply something stay on the page.
- **Long areas fold.** In Completion, the Wardrobe, the Garage, Weapons and Stats each panel folds to its title row,
  with what it holds and whether it's experimental. The first panel starts open, the page remembers the ones you open
  or fold, and one button opens or folds them all. Completion went from about 7,500 pixels tall to 1,500.
- **Stats** rows are tighter, with each stat's note in its tooltip, and the long list of every stat row starts
  folded.
- **Dropdowns** draw their own arrow, so a long choice ends in an ellipsis instead of running under it; the full text
  is in its tooltip.
- **The 3D view** keeps Reset view, Turntable and High detail on the stage, the configuration and paints in one row
  below, and the note about the model in a tooltip. Cars and garments are framed by their corners with room around
  them, and cars stand on a soft floor at every detail level.
- The README's screenshots and GIFs show the new layout.

## 0.8.0

View in 3D, Save Garage's 3D views, for the cars in the Garage and the garments in the Wardrobe. Off until you turn
it on.

- **3D views (Settings).** One switch. Off, SaVIt asks no other server for anything, as before. On, the Garage and the
  Wardrobe load the list of Save Garage's 3D models from savegarage.dev, where NotHGM hosts the models exported from
  the game's files, and View in 3D loads a model when you open it. The requests carry no cookies, no referrer and
  nothing about your saves.
- **Cars** open in a showroom: the configuration closest to the car's record in the save, with its mods and livery,
  clear-coated paint, glass, chrome and tyres. Try the model's other configurations, the game's paints for it and a
  high-detail version. Nothing in a 3D view changes the save.
- **Garments** open in the colourway the item has, with strand hair drawn at a real width, and a high-detail version
  where there is one.
- Drag, the wheel or the keyboard (arrows, plus and minus, 0) turns and zooms; the turntable stops when you drag and
  stays off when the system asks for reduced motion.
- **Checked before shown.** Every model must be a glTF binary with everything inside it, as Save Garage checks them;
  nothing in a model can make the page load anything from elsewhere. The page's security policy names savegarage.dev
  only while 3D views are on.
- three.js 0.170.0 and meshoptimizer's decoder (MIT, unmodified) ship in `public/vendor` with their hashes, checked
  by the tests. 14 more tests: the model checks on the server and in the page, the policy, and how a car is put
  together from its files.

## 0.7.0

The Money area catches up with Save Garage's money panel.

- **BuckMe pending (experimental).** Deposits BuckMe hasn't paid in yet get their own card. SaVIt writes them the way
  Save Garage does: one inventory row, and the ledger's queue split into entries of half the BuckMe limit, at most 100,
  that the game pays into checking as room opens up. Entries the game wrote are kept.
- **Fixes for the bank.** Money an older Save Garage put in Family Savings boxes under the bank, where the game can't
  spend it, is made spendable. A bank past its own money boxes is brought back to them. The BuckMe limit those boxes
  raise is put back to the game's own (experimental). Each problem is shown next to the bank, with what is wrong and
  the button that fixes it.
- **More than the safe maximum (experimental).** "Allow more", under the bank and BuckMe pending, goes past the plain
  maximum: extra $85,000 stacks for the bank (at most 100), larger entries for BuckMe pending. The game may not spend
  or accept them, so each is marked.
- **The bank's tier and quick amounts.** The checking account shows its BuckMe tier (Standard, Silver, Gold or
  Premium) and adds $100,000 or $1,000,000 in one click.
- **Copy to other saves** carries "Allow more" and the BuckMe limit fix to saves that can take them.
- **Save Garage's money tests, ported.** 49 more tests: BuckMe pending, the big queue, the four Black-tier boxes,
  cash by owner, the empty bank and the bed stash, and a check of the Money area's controls.

## 0.6.0

Saves from other platforms, a real map of Leonida for where you load in, and plates as Save Garage has them.

- **Saves from other platforms (experimental).** Save Garage's PS5, Xbox and PC-port support, the file side of it:
  Settings opens a decrypted PS5 save, a Garlic Manager save file, a GarlicSaves chives.dat, Xbox blobs or a cloud-save
  download, or a VIctory export or backup, and adds its saves to the vault as checkpoints. **Export…** on a slot or a
  checkpoint writes a save for a PS5, an Xbox or another PC port. Saves that come in their container keep the game's
  own encrypted bytes. Nothing goes online: GarlicSaves, PS5 pairing and the Xbox cloud stay Save Garage's.
- **A real map for where you load in.** The World area's plot of dots is now Save Garage's picture of Leonida from
  above, with the game's county, town and area names (more of them as you zoom in). Drag to move, scroll or use the
  buttons to zoom, jump to the whole map or to where the player is, and click to drop a marker as before.
- **Plates, as Save Garage has them.** A plate change on a car parked in a garage is tested in the game, so it's no
  longer counted as experimental. The plates Save Garage hasn't seen the game keep (the placeholder plate, or a record
  the game sometimes saves as the placeholder) are marked Experimental with the reason, and a plate that ends in a blank
  says the game will show the car's registered plate instead.
- **Large replies are compressed again.** A mangled pattern had stopped SaVIt from gzipping big API replies since
  0.2.0.
- **The skipped tests, listed.** `docs/SKIPPED-TESTS.md` sorts the engine tests that skip by
  why: most need Save Garage's private saves or a save further into the game. `npm run test:skips` makes the list
  again from the saves on your computer.

## 0.5.1

Merge Cars, the last of Save Garage's edits SaVIt didn't have, and a README with demos.

- **Garage: Merge Cars.** Save Garage's My Mods (a feature by expcodes): put any car's parts on a parked car, or take
  its own parts off. Save Garage picks them in a 3D viewer; SaVIt lists every model's parts by slot, and a part put on
  takes the place of what the car has in that slot. Experimental.
- **Fixed: the Outfit editor's search took one letter.** Typing in "Add a piece" redrew the editor and lost the cursor
  after the first key. A redraw of an Edit area now keeps the field you're typing in.
- **Fixed: the review marked both wallets experimental** when Lucia's emptied wallet was changed with Jason's. Each
  line now says whether its own account is experimental.
- **The README** is shorter, with a banner, badges and four GIF demos; the long parts moved to `docs/`.
  The demos are recorded by `scripts/demos.mjs` with a GIF encoder of its own (`scripts/gif.mjs`), and `npm test`
  checks every link in the Markdown.

## 0.5.0

SaVIt now edits what Save Garage edits. Its engine is ported to JavaScript in `lib/sg`, one module per Python module.
Features Save Garage calls experimental are marked Experimental here too.

- **`savit.exe`**: SaVIt in one file with Node included, for Windows without Node. Built by the release workflow,
  with `SHA256SUMS.txt`. Also `--version` and `--selftest`.
- **The Edit tab.** Changes wait in a queue that survives a restart. Review shows what the edit does, worked out on the
  save, before anything is written, and the save is checkpointed first. Queued edits can be copied to other saves, and
  Apply again finishes lines an older edit left short.
- **Character**: the relationship, the criminal profile, skills and the special meter, as before, in the new tab.
- **Weapons and ammo**: add guns (tested, untested, or copied from the other character), kits and parts, ammo counts
  and the ammo types a character has none of.
- **Wardrobe**: the Outfit editor (saved outfits piece by piece, share codes and files, your own photo of each slot),
  ready-made looks, Wear by hash, the Barber, Tattoos, the nail salon and story hairstyles.
- **Garage**: plates, upgrades, owners, a mod shop per parked car (parts from other cars too), police looks, replace a
  car with another model, take a car out, and shared cars as codes and files.
- **Completion**: the 100% checklist, collectibles, gang operations, hideout watches, optional tasks (read only) and
  missed events.
- **World**, **Stats** and **Save data** areas, and **Fix**: repair an inventory another tool damaged, looks, story
  hair, story flags and social posts.
- The page's address follows the view, so a link or a reload opens the same save and area.
- A README with screenshots, a contributing guide, issue forms, and About in Settings.

Not ported, on purpose: Save Garage's 3D views, Merge Cars, and its PS5 and Xbox plumbing.

## 0.4.0

- Money: the safehouse stash, the checking account and Family Savings, with the money stats and the bank ledgers
  kept in step (a port of Save Garage's money editor).
- An empty wallet can be filled again (experimental): the game drops the cash entry when a character carries nothing.

## 0.3.0

- Renamed to SaVIt. Settings and the vault move from `%LOCALAPPDATA%\vi-save-manager` on their own.
- Edit the relationship (and an experimental override), the criminal profile's breaking points, every skill and the
  special meter.

## 0.2.0

- The vault: every save the game writes, kept as compact deltas in one SQLite file, restored byte for byte.
- Background capture, a timeline of checkpoints by play session, the save overview, the JSON explorer and Compare.
- Wallet and criminal profile edits.
