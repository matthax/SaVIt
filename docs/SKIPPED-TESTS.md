[Savit](../README.md) › [Docs](README.md) › Skipped tests

# Skipped tests

`npm test` runs 1769 engine tests; on the computer this list was made on, 1671 passed, 0 failed and 98 were skipped. Each skipped test says why. `node scripts/skips.mjs` makes this list again from the saves on your computer, so it can be shorter there.

| Why | Tests |
|---|---|
| [A save further into the game than the ones here](#a-save-further-into-the-game-than-the-ones-here) | 28 |
| [Data exported from the game](#data-exported-from-the-game) | 3 |
| [Save Garage's own page and tools](#save-garages-own-page-and-tools) | 9 |
| [Save Garage's private saves](#save-garages-private-saves) | 57 |
| [Cases Savit doesn't have](#cases-savit-doesnt-have) | 1 |

## A save further into the game than the ones here

Checks on real saves that need something the saves on this computer don't have yet: a free spot in a bought garage, parked cars with records, an edition car. They run, read only, on any saves Savit finds that have it.

- [garage_156.test.mjs](../test/sg/garage_156.test.mjs)
  - TrackerInTheParking: only with experimental: no real save has a tracked car in a safehouse parking
  - TrackerInTheImpound: impound: no real save has an impounded car with a tracker
- [garage_85_jugular.test.mjs](../test/sg/garage_85_jugular.test.mjs)
  - Issue85OnGameSaves: a save that has the elegy is a no op without the flag: no real save has the Elegy (B7a: waiting for delivery)
  - JugularOnRealSave: refused then added with experimental then a no op again: no real save has a free garage spot
  - JugularOnRealSave: replace with a jugular is refused without experimental: no real save has a parked garage car
- [garage_add_block.test.mjs](../test/sg/garage_add_block.test.mjs)
  - Engine: the mega save: no real save is at the vehicle limit with a spot free
- [garage_aircraft_call.test.mjs](../test/sg/garage_aircraft_call.test.mjs)
  - RealSave: round trip: no real save here has a free garage spot (save-garage uses its private real save)
  - RealSaveTank: round trip: no real save here has a free garage spot (save-garage uses its private real save)
  - RealSaveHelicopter: round trip: no real save here has a free garage spot (save-garage uses its private real save)
- [garage_edition_record_196.test.mjs](../test/sg/garage_edition_record_196.test.mjs)
  - Engine: the whole edit on a game written save: no real save has the Ultimate Edition and a free garage spot
  - AddOnNotInTheSave: a save with the add on: no real save shows the Ultimate Edition and the Vintage Vice City Pack
- [garage_rebuild.test.mjs](../test/sg/garage_rebuild.test.mjs)
  - RealSave: garage seen add writes complete record and registration: no real save has a free garage spot
  - RealSave: explicit none add still writes no record: no real save has a free garage spot
  - RealSave: replace with a garage seen car writes complete record: no real save has a parked garage car
  - RealSave: garage unseen refused then allowed with experimental: no real save has a free garage spot
  - RealSave: special add keeps its donor record: no real save has the Rhino and a free garage spot
- [garage_remove.test.mjs](../test/sg/garage_remove.test.mjs)
  - RealSave: remove changes only the inventory and records: no real save with a parked garage car with a record
  - RealSave: add then remove restores the inventory and records: no real save with a free garage spot
  - RealSave: replace puts the model in the freed spot: no real save with a parked garage car with a record
- [garage_spec_with_plate.test.mjs](../test/sg/garage_spec_with_plate.test.mjs)
  - the playthrough save: no real save with a free garage spot
- [garage_story_given.test.mjs](../test/sg/garage_story_given.test.mjs)
  - Give: a sold garage still gets its purchase: no real save without the Persistence garage has a ledger entry of Lucia's
- [garage_trackers.test.mjs](../test/sg/garage_trackers.test.mjs)
  - AddsAreThe149CarLessItsTracker: every model that had one: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
  - AddsAreThe149CarLessItsTracker: police looks and replacements: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
  - AddsAreThe149CarLessItsTracker: a car without one is written as before: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
  - PoliceVariants: added then given a tracker then untracked: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
  - PoliceLookFlag: added cars: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
  - PoliceLookIsThePlainCarButTheParts: same row, rows and sections as the plain car: no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)
- [partswap_155.test.mjs](../test/sg/partswap_155.test.mjs)
  - GameSavesReadAsBefore: no other parts: no parked car with mod slots in the real saves

## Data exported from the game

Checks that the data tables match the game's own files, which Save Garage exports on its machine. Savit ships the tables, not the game files.

- [garage_coverage.test.mjs](../test/sg/garage_coverage.test.mjs)
  - GameList: every game model is catalogued or documented: needs the game's vehicle data save-garage reads (vehicles.json, not on this machine)
- [garage_standouts_155.test.mjs](../test/sg/garage_standouts_155.test.mjs)
  - TheData: generator is in step: needs the game data and the recipes on save-garage's machine (not on this machine)
- [police_badges.test.mjs](../test/sg/police_badges.test.mjs)
  - the game data (badges have no item id): the game data is not on this machine

## Save Garage's own page and tools

Checks of Save Garage's page (ui/app.js, its translations), its server or its build tools. Savit's page and server are its own; Savit never runs Save Garage's code.

- [garage_saved_draft.test.mjs](../test/sg/garage_saved_draft.test.mjs)
  - SavedGarageDraft: reopen keeps edits local to the original save: left out: checks save-garage's own page (ui/app.js), not lib/sg
  - SavedGarageDraft: gaTidy drops per car edits on spot remove and shared replace: left out: checks save-garage's own page (ui/app.js), not lib/sg
  - SavedGarageDraft: gaTidy drops per car edits of a loose car removed by its guid: left out: checks save-garage's own page (ui/app.js), not lib/sg
- [levels.test.mjs](../test/sg/levels.test.mjs)
  - the page's text (save-garage's ui/app.js and i18n): save-garage's own page; Savit's page is its own
- [modded_looks.test.mjs](../test/sg/modded_looks.test.mjs)
  - page: the group, its path, translations: reads save-garage's ui/app.js and ui/i18n: not Savit's page
- [outfit_layers.test.mjs](../test/sg/outfit_layers.test.mjs)
  - page: picker, add piece by code, translations: reads save-garage's ui/app.js and ui/i18n: not Savit's page
- [removeclothes.test.mjs](../test/sg/removeclothes.test.mjs)
  - wiring: the API and the page: save-garage's app.py and ui/app.js; Savit's server and page are their own
- [story_outfits.test.mjs](../test/sg/story_outfits.test.mjs)
  - writer: story_rows and read_missions: runs save-garage's tools/gen_gamewardrobe.py
- [trunk_outfits.test.mjs](../test/sg/trunk_outfits.test.mjs)
  - the page shows the tip in 12 languages: save-garage's ui/app.js and i18n; Savit's page is its own

## Save Garage's private saves

Checks Save Garage runs on saves its owner and testers sent in: they aren't published, so Savit can't run them. The same code is checked on synthetic saves in the same files.

- [garage_156.test.mjs](../test/sg/garage_156.test.mjs)
  - TrackerInTheParking: read: needs save-garage's private DELIVERED (not on this machine): its four cars in a safehouse's parking
  - PoliceTempestaBesideThePlainOne: police look goes in: needs save-garage's private PLAIN_TEMPESTA (not on this machine): a plain Tempesta parked in a one-spot garage
  - PoliceTempestaBesideThePlainOne: plain add still owned already: needs save-garage's private PLAIN_TEMPESTA (not on this machine): a plain Tempesta parked in a one-spot garage
  - PoliceTempestaBesideThePlainOne: police look into the plain ones spot is refused: needs save-garage's private PLAIN_TEMPESTA (not on this machine): a plain Tempesta parked in a one-spot garage
  - PoliceTempestaBesideThePlainOne: copied to another save: needs save-garage's private PLAIN_TEMPESTA (not on this machine): a plain Tempesta parked in a one-spot garage
- [garage_game_variants.test.mjs](../test/sg/garage_game_variants.test.mjs)
  - CalledAircraftTracker: untrack: needs the owner's PS5 LAZER test save from save-garage's machine (not on this machine)
- [garage_mergecars_156.test.mjs](../test/sg/garage_mergecars_156.test.mjs)
  - OnARealSave: round trip and crc: needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde
  - OnARealSave: reapply is a no op: needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde
  - OnARealSave: tracker word refused: needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde
  - OnARealSave: no experimental needed: needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde
  - OnARealSave: a car not parked is left alone: needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde
- [garage_mods_155.test.mjs](../test/sg/garage_mods_155.test.mjs)
  - Evidence: word and row agree: needs save-garage's private A6a (not on this machine)
  - OnARealSave: refusals: needs save-garage's private A6a (not on this machine)
  - OnARealSave: round trip: needs save-garage's private A6a (not on this machine)
- [garage_mods_force_156.test.mjs](../test/sg/garage_mods_force_156.test.mjs)
  - OnARealSave: force off still refuses: needs save-garage's private A6a (not on this machine)
  - OnARealSave: forced wrong slot part is written: needs save-garage's private A6a (not on this machine)
  - OnARealSave: crc is recomputed right: needs save-garage's private A6a (not on this machine)
  - OnARealSave: forced slot the model lacks: needs save-garage's private A6a (not on this machine)
  - OnARealSave: read back mismatch is accepted not aborted: needs save-garage's private A6a (not on this machine)
  - OnARealSave: forced stock on non nullable slot: needs save-garage's private A6a (not on this machine)
  - OnARealSave: tracker still refused even forced: needs save-garage's private A6a (not on this machine)
  - OnARealSave: forced write is idempotent: needs save-garage's private A6a (not on this machine)
- [garage_mods.test.mjs](../test/sg/garage_mods.test.mjs)
  - Evidence: bought parts: needs save-garage's private B7a and B7b (not on this machine)
  - OnARealSave: read shape: needs save-garage's private A6a (not on this machine)
  - OnARealSave: refusals: needs save-garage's private A6a (not on this machine)
  - OnARealSave: swap a part: needs save-garage's private A6a (not on this machine)
  - OnARealSave: stock and a new slot: needs save-garage's private A6a (not on this machine)
  - OnARealSave: two cars at once: needs save-garage's private A6a (not on this machine)
- [garage_moves.test.mjs](../test/sg/garage_moves.test.mjs)
  - RealSave: move changes only the inventory: needs save-garage's private decrypted SARC0005 (not on this machine)
  - RealSave: spots and cars that cant move: needs save-garage's private decrypted SARC0005 (not on this machine)
  - ReportedSwap: the swap across garages is refused: needs save-garage's third-party test save 'test vicos' (not on this machine)
  - ReportedSwap: swap within a garage round trip: needs save-garage's third-party test save 'test vicos' (not on this machine)
  - ReportedSwap: the writer puts the caracara where the game parks a car: needs save-garage's third-party test save 'test vicos' (not on this machine)
- [garage_names.test.mjs](../test/sg/garage_names.test.mjs)
  - edition cars read: needs save-garage's private 24 Nov 2026 backup (SARC0005, not on this machine)
- [garage_only_warning.test.mjs](../test/sg/garage_only_warning.test.mjs)
  - a real save reads them as garage only: needs save-garage's private SARC0005 (both edition cars parked; not on this machine)
- [garage_police_alias_cr5013.test.mjs](../test/sg/garage_police_alias_cr5013.test.mjs)
  - PoliceRowIsTheTestedAdd: the row rebuilds the ps5 tested saves byte for byte: needs save-garage's private 1.45.0 PS5 test build (PS5TEST step2-4.jsav, not on this machine)
- [garage_police_kit.test.mjs](../test/sg/garage_police_kit.test.mjs)
  - RealSave: round trip: needs save-garage's private 1.45.0 PS5 test save (REAL, a police '19 Buffalo in the Vice Beach livery; not on this machine)
- [garage_police_variants.test.mjs](../test/sg/garage_police_variants.test.mjs)
  - ReadBack: the tested police cars are no variant: needs save-garage's private saves after the PS5 test (REPLAYED, not on this machine)
  - ReadBack: the game's patrol tempesta: needs save-garage's private PATROL save (a patrol Tempesta on the street, not on this machine)
- [garage_spec_with_plate.test.mjs](../test/sg/garage_spec_with_plate.test.mjs)
  - sarc0005: needs save-garage's private 24 Nov 2026 backup SARC0005 (not on this machine); the check above runs on this computer's saves
- [garage_standout_where_186.test.mjs](../test/sg/garage_standout_where_186.test.mjs)
  - Engine: backup with the reporter's layout: needs save-garage's private 24 Nov 2026 backup (not on this machine)
- [garage_story_given.test.mjs](../test/sg/garage_story_given.test.mjs)
  - GameWritten: owned in the game written save: needs save-garage's private LATE_SAVE (not on this machine): ricothebold's Chapter 3 save, which owns both
- [garage_tracker.test.mjs](../test/sg/garage_tracker.test.mjs)
  - OwnerSaves: states: needs save-garage's private 24 Nov 2026 backup (not on this machine)
  - OwnerSaves: same values as the game wrote: needs save-garage's private 24 Nov 2026 backup (not on this machine)
  - OwnerSaves: whole garage path and done save untouched: needs save-garage's private 24 Nov 2026 backup (not on this machine)
  - OwnerSaves: copy carries it only where it can go: needs save-garage's private 24 Nov 2026 backup (not on this machine)
  - OwnerSaves: byte for byte the image tested on the ps5: needs save-garage's private PS5 test images (not on this machine)
- [garage_trackers.test.mjs](../test/sg/garage_trackers.test.mjs)
  - ThePS5TestedPoliceCars: new add is the tested save with the tracker taken out: needs save-garage's private 1.45.0 PS5 test build (not on this machine)
  - OnCarsTheGameSaved: every parked one: needs save-garage's private 1 Dec 2026 download (not on this machine)
  - PoliceLookFlag: the game kept the look and the tracker when it saved the cars: needs save-garage's private saves replayed after the PS5 test (not on this machine)
  - TrackerRemovalSwitchBeside: the switch and an added car: needs save-garage's private 24 Nov 2026 backup (the last save before "¡Dale Mamba!"; not on this machine)
- [outfits_place.test.mjs](../test/sg/outfits_place.test.mjs)
  - data: the studio nine are the Outfit Studio queue's entries: the Outfit Studio queue is save-garage's owner's file
  - data: the records are the tested ones: the PS5-tested Leonida save is save-garage's owner's file
- [partswap_155.test.mjs](../test/sg/partswap_155.test.mjs)
  - OnARealSave: refusals: needs save-garage's private A6a (not on this machine)
  - OnARealSave: round trip: needs save-garage's private A6a (not on this machine)
  - OnARealSave: with mods in one edit: needs save-garage's private A6a (not on this machine)
  - OnARealSave: an own part is a mod: needs save-garage's private A6a (not on this machine)

## Cases Savit doesn't have

Checks for a build without a module Savit includes.

- [activities2_unlocks.test.mjs](../test/sg/activities2_unlocks.test.mjs)
  - without weaponunlocks: read reports the lists, the extra is refused, a line still writes: weaponunlocks is there
