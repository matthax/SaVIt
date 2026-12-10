# Credits

**Based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage)**

Savit's save editing is a port of [Save Garage](https://github.com/NotHGM/save-garage)'s engine to JavaScript. What
the save holds, where, and what the game accepts was worked out by NotHGM and the Save Garage community: the
research, the reference saves, the recipes and the tests on real consoles are theirs. Their own credits, unchanged,
are in [CREDITS-save-garage.md](CREDITS-save-garage.md); everyone named there is part of what Savit can do.

Savit is a modified version of Save Garage, not the official one, and NotHGM doesn't make, check or support it.
Please don't take Savit's problems to Save Garage: open an issue here instead.

Save Garage itself started from, and includes, work by others under the same licence: gta6-save-editor by
CoreyLyu76 (the money editor), GarlicTransfer by earthonion, GTA-VI-61-CheatCodes-Unlocker by EizoVoid (the cheat
mapping, in `data/sg/cheatdata.json`), ViceHex by spk-c, and gta6-ps5-to-victory by Noamb15 (MIT). The parts of those
that Savit carries came through Save Garage's engine; see its NOTICE (included in Savit's [NOTICE](NOTICE)).

Merge Cars is a feature by [expcodes](https://github.com/expcodes) ([save-garage: My Mods edition](https://github.com/expcodes/save-garage)),
ported into Save Garage and from there into Savit: the part-swap code and its slot data (`lib/sg/mm_gmods154.mjs`).
Savit's Merge Cars panel lists the parts by slot in place of Save Garage's 3D Workbench.

The World area's map of Leonida is Save Garage's: the picture from above and the place names (`data/sg/map`, from its
`ui/map`) and the ground grid that gives a marker its height (`data/sg/ground.bin.gz`), which its tools made from map
data derived from the game's files. Savit draws them in a flat map of its own; the 3D maps stay Save Garage's.

Saves from other platforms (`lib/platforms.mjs`) is a port of Save Garage's `engine/platforms.py` and the parts of its
`engine/xboxsave.py` that go with it, files only. Save Garage adapted parts of those from ViceHex by spk-c and from
gta6-ps5-to-victory by [Noamb15](https://github.com/Noamb15/gta6-ps5-to-victory) (MIT); that licence's notice is
carried in `lib/platforms.mjs`.

## Savit

- The vault, background capture, exact restores (an LZ4 encoder that reproduces the game's output), the PC save
  container (ASAV) and the web app.
- Built with Node.js and nothing else: `node:sqlite`, `node:zlib` (zstd) and `node:http`.
- The slot files and their companion layout: ViceHex. Research into the PC save format: Neon Tide.

## Licence

GNU General Public License version 3, with the additional terms in [NOTICE](NOTICE) for the material from Save
Garage. Grand Theft Auto VI is a trademark of Take-Two Interactive; Savit is a fan-made tool, not made, approved or
endorsed by Rockstar Games or Take-Two Interactive.
