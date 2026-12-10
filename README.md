<p align="center">
  <img src="docs/img/banner.svg" alt="Savit: keep every save, edit anything in it. A save manager and editor for GTA VI story saves on PC." width="100%">
</p>

<p align="center">
  <a href="https://github.com/matthax/savit/releases"><img src="docs/img/badges/windows.svg" alt="Windows: savit.exe, no install"></a>
  <a href="docs/RUNNING.md#with-nodejs"><img src="docs/img/badges/node.svg" alt="Or Node 22.15+, no dependencies"></a>
  <img src="docs/img/badges/saves.svg" alt="Saves: GTA VI story, PC">
  <a href="https://github.com/NotHGM/save-garage"><img src="docs/img/badges/engine.svg" alt="Editor: Save Garage, ported"></a>
  <a href="LICENSE"><img src="docs/img/badges/licence.svg" alt="Licence: GPL-3.0"></a>
</p>

Savit copies every save GTA VI writes on PC into a small vault, so any point in your playthrough is one click away.
It edits everything Save Garage edits: money, the characters, weapons and ammo, the wardrobe, the garage, completion
and the world. It runs on your computer and opens in your browser. Nothing is uploaded anywhere.

> Based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage)
>
> Savit's editor is a port of Save Garage's engine to JavaScript. Savit is a modified version of Save Garage, not the
> official one, and NotHGM doesn't make, check or support it. Please report Savit's problems
> [here](https://github.com/matthax/savit/issues), not to Save Garage. See [CREDITS.md](CREDITS.md) and [NOTICE](NOTICE).

<p align="center">
  <img src="docs/screenshots/overview.png" alt="A save in Savit: the playthrough strip across the top, the slots on the left, money, criminal profiles and the relationship on the right" width="100%">
</p>

## Get it

**Windows, nothing to install:** download `Savit-<version>-windows-x64.exe` from
[Releases](https://github.com/matthax/savit/releases) and run it. It starts in the background and opens
http://localhost:5177 in your browser. Running it again just opens the page. The exe isn't signed, so SmartScreen may
ask first: [what to click](docs/RUNNING.md#the-windows-exe).

**With Node.js 22.15 or newer:** download `Savit-<version>-node.zip` (or clone this repository) and double-click
`start.cmd`. There are no dependencies.

Savit keeps running in the background so it can copy saves while you play. **Settings** stops it, and can start it when
you sign in to Windows. [Running it](docs/RUNNING.md) has the details and the command-line options.

## What it does

| | |
|---|---|
| **Keeps every save** | The game keeps only the newest version of each slot. Savit copies every version as it's written, shows your playthrough as a strip of checkpoints by play session, and puts any of them back, byte for byte. |
| **Edits anything in it** | Money, Character, Weapons and ammo, Wardrobe, Garage, Completion, World, Stats, Save data and Fix. Changes wait in a queue; Review shows what they'll do before anything is written, and Undo puts the save back. |
| **Explores and compares** | Every section of a save as a JSON tree, and any two saves or checkpoints side by side, field by field. |

Everything in each area, and what was left out of Save Garage on purpose: [Features](docs/FEATURES.md).

## A look around

| | |
|---|---|
| ![History: every checkpoint by play session, with restore, compare and notes](docs/screenshots/history.png) | ![Review before apply: what an edit does, worked out on the save first](docs/screenshots/review.png) |
| **History.** Every checkpoint, grouped by play session. | **Review and apply.** Every queued edit, worked out on the save before it's written. |
| ![Completion: the 100% checklist as blocks sized by weight](docs/screenshots/completion.png) | ![Weapons: guns grouped by kind, ready to add](docs/screenshots/weapons.png) |
| **Completion.** The 100% checklist, each line as wide as it counts. | **Weapons and ammo.** Guns by kind, kits, parts and ammo. |
| ![Wardrobe: the outfit editor with a saved outfit's pieces](docs/screenshots/wardrobe.png) | ![Garage: cars, plates, upgrades and where each is parked](docs/screenshots/garage.png) |
| **Wardrobe.** Build saved outfits piece by piece, and add your own photo of each. | **Garage.** Plates, upgrades, the mod shop, Merge Cars, owners and share codes. |
| ![Compare: two checkpoints field by field](docs/screenshots/compare.png) | ![Explorer: every section of a save, with the stats table named](docs/screenshots/explorer.png) |
| **Compare.** Any two saves or checkpoints, field by field. | **Explorer.** Everything in a save, section by section. |

The pictures come from a copy of a save, taken by `node scripts/shots.mjs` ([Development](docs/DEVELOPMENT.md#pictures)).

## Safe by design

> [!IMPORTANT]
> **Close the game before you edit or restore.** Savit refuses to write to the game's folder while `larp.exe` runs,
> because the game would overwrite the change. Capturing saves and reading them work while you play.

> [!NOTE]
> Every write is a new version of the slot, read back and checked before Savit calls it done, and a checkpoint of the
> save is taken first. Savit listens only on 127.0.0.1 and never touches the game's own files.
> [How it works](docs/HOW-IT-WORKS.md).

> [!WARNING]
> Edits Save Garage marks experimental are marked **Experimental** here too, and each says what the game may do with
> it, such as hide an outfit or not show a part. The checkpoint taken before each write is your way back.

## Docs

| Page | What's in it |
|---|---|
| [Features](docs/FEATURES.md) | Every Edit area in full, History and Restore, Explorer and Compare, and what wasn't ported |
| [Running it](docs/RUNNING.md) | The exe and SmartScreen, Node, stopping and starting, command-line options |
| [How it works](docs/HOW-IT-WORKS.md) | The rules every write follows, and the vault: small, exact and fast with thousands of saves |
| [Format notes](docs/FORMAT.md) | The PC story save: header, JSAV body, known sections, where money lives |
| [Development](docs/DEVELOPMENT.md) | Tests, the code's layout, the picture scripts and the release process |
| [CHANGELOG](CHANGELOG.md) | What changed in each version |

## Credits and licence

- **The editor:** [Save Garage](https://github.com/NotHGM/save-garage) by NotHGM and the people it credits
  ([CREDITS-save-garage.md](CREDITS-save-garage.md)): the field map, the edit rules and the research behind them.
  Merge Cars is a feature by [expcodes](https://github.com/expcodes).
- **Slot files and companion layout:** ViceHex. **Format research:** Neon Tide.

GNU General Public License version 3 ([LICENSE](LICENSE)), with the additional terms in [NOTICE](NOTICE) for the
material from Save Garage. Grand Theft Auto VI is a trademark of Take-Two Interactive; Savit is a fan-made tool, not
made, approved or endorsed by Rockstar Games or Take-Two Interactive.
