# Savit

**Keep every save. Edit anything in it.** Savit is a save manager and editor for GTA VI story saves on PC. It copies
every save the game writes into a small vault, so any point in your playthrough is one click away. It edits everything
Save Garage edits: money, the characters, weapons and ammo, the wardrobe, the garage, completion and the world.

It runs on your computer and opens in your browser. Nothing is uploaded anywhere.

![A save in Savit: the playthrough strip across the top, the slots on the left, money, criminal profiles and the relationship on the right](docs/screenshots/overview.png)

> Based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage)
>
> Savit's editor is a port of Save Garage's engine to JavaScript. Savit is a modified version of Save Garage, not the
> official one, and NotHGM doesn't make, check or support it. Please report Savit's problems
> [here](https://github.com/matthax/savit/issues), not to Save Garage. See [CREDITS.md](CREDITS.md) and [NOTICE](NOTICE).

## Get it

**Windows, nothing to install:** download `Savit-<version>-windows-x64.exe` from
[Releases](https://github.com/matthax/savit/releases) and run it. It starts in the background and opens
http://localhost:5177 in your browser. Running it again just opens the page.

- Windows SmartScreen may say it doesn't know the app, because the exe isn't signed: click **More info**, then
  **Run anyway**. Each release lists the exe's SHA-256 in `SHA256SUMS.txt` if you want to check it.
- The exe is Node.js with Savit inside it ([Node's single executable applications](https://nodejs.org/api/single-executable-applications.html)),
  built from this repository by the release workflow.

**With Node.js 22.15 or newer:** download `Savit-<version>-node.zip` from Releases (or clone this repository) and
double-click `start.cmd`, or run:

```powershell
node server.mjs --daemon --open
```

There are no dependencies: SQLite and zstd come with Node.

**Stopping and starting.** Savit keeps running in the background so it can copy saves while you play. To stop it, go
to **Settings** and click **Stop the app**. To start it whenever you sign in to Windows, turn on **Start when I sign in
to Windows** in Settings (a shortcut in your Startup folder; turning it off removes it).

## A look around

| | |
|---|---|
| ![History: every checkpoint by play session, with restore, compare and notes](docs/screenshots/history.png) | ![Review before apply: what an edit does, worked out on the save first](docs/screenshots/review.png) |
| **History.** Every checkpoint, grouped by play session. | **Review and apply.** Every queued edit, worked out on the save before it's written. |
| ![Completion: the 100% checklist as blocks sized by weight](docs/screenshots/completion.png) | ![Weapons: guns grouped by kind, ready to add](docs/screenshots/weapons.png) |
| **Completion.** The 100% checklist, each line as wide as it counts. | **Weapons and ammo.** Guns by kind, kits, parts and ammo. |
| ![Wardrobe: the outfit editor with a saved outfit's pieces](docs/screenshots/wardrobe.png) | ![Garage: cars, plates, upgrades and where each is parked](docs/screenshots/garage.png) |
| **Wardrobe.** Build saved outfits piece by piece, and add your own photo of each. | **Garage.** Plates, upgrades, the mod shop, owners and share codes. |
| ![Compare: two checkpoints field by field](docs/screenshots/compare.png) | ![Explorer: every section of a save, with the stats table named](docs/screenshots/explorer.png) |
| **Compare.** Any two saves or checkpoints, field by field. | **Explorer.** Everything in a save, section by section. |

The screenshots come from a copy of a save, taken by `node scripts/shots.mjs` (see [Development](#development)).

## What it does

### Keeps every save

The game (under the larp loader) keeps only the newest version of each slot: when it writes autosave v25, it deletes v24. Savit watches the
saves folder and copies each version into the vault the moment it's complete.

- **The playthrough strip** across the top shows every checkpoint, grouped by play session, with completion over time.
  Hover over a mark to see that save and click it to open it.
- **History** lists every checkpoint, newest first. Search titles, notes and places, filter by slot or kind, and
  restore, compare, explore, add a note or move to the trash. The arrow keys move, Enter opens, Delete trashes.
- **Restore** puts any checkpoint back into any slot, as the newest save or keeping its time, byte for byte.
- **Overview** shows what a save holds: each character's money, criminal profile, skills and inventory, the
  relationship, and where you stood on a map of your saves. Name a spot ("Safehouse") and saves near it show the name.

### Edits anything in it

The **Edit** tab has an area for each part of the save. A change you make waits in the bar at the bottom; **Review and
apply** shows exactly what the edit will do, then makes every change in one go, with a checkpoint of the save first.
The toast's **Undo** puts it back. The queue is kept across a restart, and if the game saves in the meantime Savit says
so before you apply.

| Area | What you can change |
|---|---|
| Money | Both wallets (including a wallet the game emptied), the safehouse stash, the checking account and Family Savings, with the money stats and the bank's ledger kept in step |
| Character | Criminal profile and breaking points, skills, the special meter, the relationship and its override, levels and growth |
| Weapons and ammo | Add weapons, fill ammo and consumables, attachments and tints, weapon gear |
| Wardrobe | Add clothes from the game's catalog, saved outfits, the Outfit editor (piece by piece, with share codes and your own photo of each outfit), wearing an item by hash, story hairstyles, the barber, tattoos and nails, and taking things back out |
| Garage | Add, replace, move and remove vehicles, mods and parts from other cars, Merge Cars (any car’s parts, from expcodes’ My Mods), plates, colours and liveries, police lights, share codes for a car, properties and the tracker |
| Completion | The 100% checklist: collectibles, activities, challenges and cheats, gyms, hobbies, robberies, side missions, gangs and more, with the 100% figure worked out the way the game does |
| World | Time, health and armour, the map, where you load in, radio stations and phone contacts |
| Stats | Every stat in the save, with names |

Edits Save Garage marks experimental are marked **Experimental** here too. Save Garage tests on PS5 saves; Savit runs
the same engine on PC saves and checks every edit by reading the save back.

Not ported from Save Garage, on purpose:

- **3D views** of outfits and cars. Save Garage loads models exported from the game from its own website; Savit
  fetches nothing from anyone else's server. Merge Cars is here without them: Savit lists every car's parts by slot.
- **PS5 and Xbox plumbing:** console pairing, decryption, cloud sync and the firewall helper. Savit is for PC saves.

### Explore and compare

- **Explorer** shows every section of a save as a JSON tree, with the names of hashed keys where they are known.
- **Compare** diffs any two saves or checkpoints field by field. To find where something lives, checkpoint, do one
  thing in the game, save, and compare the two.

## Safety

- **The game must be closed to write.** Edits and restores to the game's folder are refused while `larp.exe` runs,
  because the game would overwrite them. Capture and reading work while it runs.
- **Every write is a new version.** larp loads the highest complete `v<N>` of a slot, so a write is never in place: the
  file goes to `v<N+1>.new`, is renamed to `v<N+1>` the way larp commits, then read back and verified (header checksum,
  tag, padding, sizes and companion file).
- **Checkpoints are the rollback.** One is taken before every write.
- **Local only.** The server listens on 127.0.0.1, rejects other Host headers, and needs an `x-vi: 1` header for
  anything that changes something, so a web page can't drive it.
- **Game files are never touched.** Savit writes only to the saves folder and its own data folder.

## The vault

All checkpoints live in one SQLite file, `vault.db`, in the data folder (`%LOCALAPPDATA%\savit`).

- **Small.** Each checkpoint is the save's decrypted data, compressed with zstd against a recent full copy from the same
  playthrough. A typical autosave takes 5 to 30 KB instead of 300 KB; 3,000 saves took about 8% of their size.
- **Exact.** A restore rebuilds the game's file byte for byte: the same LZ4 compression the game uses, the same padding,
  encryption, checksum and tag. Every checkpoint is checked by SHA-256 when stored and when restored. Saves that don't
  rebuild exactly (some written by other tools) are kept as the original file.
- **Fast with thousands of saves.** Each checkpoint carries a small summary, so lists never decode a save, and History
  draws only the rows on screen: 1,500 checkpoints list in about 20 ms.
- **Nothing is deleted behind your back.** Identical saves are stored once. **Thin out** moves all but the newest N auto
  checkpoints of each slot to the trash (a note protects a checkpoint, as does being yours, an edit, a restore or an
  import), and **Empty trash** is the only thing that deletes for good.
- **Import.** Settings can import every story save under a folder: old backups or loose files.

## Options

| Option | Default | Env |
|---|---|---|
| `--port <n>` | `5177` | `PORT` |
| `--data <dir>` | `%LOCALAPPDATA%\savit`: the vault, settings, your names and places, and the background log | `VI_DATA` |
| `--saves <dir>` | Found on its own: the most recently used `%LOCALAPPDATA%\<loader>\data\<id>\saves` with story slots. You can also pick it in Settings. | `VI_SAVES` |
| `--open` | Opens the page in your browser | |
| `--daemon` | Starts in the background, unless it's already running | |
| `--version` | Prints the version | |
| `--selftest` | Loads every module and data table and exits: 0 when all is well | |

Without `--daemon` it runs in the terminal until Ctrl+C. To try things without touching the game, point `--saves` at a
copy of the folder.

## Development

```powershell
npm test
```

runs the engine tests on synthetic saves (and on your real saves, read only, when it finds them), the money tests and
the self-test. `test/selftest.mjs`, `test/edits.mjs` and `test/vault.mjs` take a folder of saves and only read it.

- `lib/` is the app: the save format (`codec.mjs`, `lz4.mjs`, `jsav.mjs`), the vault, the server.
- `lib/sg/` is Save Garage's engine in JavaScript, one module per Python module with the same names, so the two can be
  read side by side. [lib/sg/PORTING.md](lib/sg/PORTING.md) has the conventions. `data/sg/` holds its data tables,
  converted from the Python by `scripts/pydata.mjs`.
- `public/` is the page: plain HTML, CSS and JavaScript, no build step.

**Screenshots.** Run a second copy on a copy of your saves (`node server.mjs --port 5179 --saves <copy> --data <scratch>`),
then `node scripts/shots.mjs http://localhost:5179 docs/screenshots`. It drives Edge or Chrome headless (or the browser
in `SAVIT_BROWSER`) at 1440×900 and writes the README's pictures. It queues and cancels one money edit; nothing is
written to the saves.

**Releases.** `node scripts/release.mjs 0.6.0` checks the tree is clean and CHANGELOG.md has a section for the version,
sets it in package.json, runs the tests, commits and tags. Pushing the tag (`git push origin main v0.6.0`) runs the
release workflow, which builds `savit.exe` with Node 26, smoke-tests it, and publishes it with the Node zip, checksums
and the changelog section. `npm run build:exe` builds the exe locally (Node 26.9 or newer).

## Format notes

`lib/codec.mjs`, `lib/lz4.mjs` and `lib/jsav.mjs` have the details.

**Story save.** It has a 0x170-byte ASAV header, then an LZ4 block, PKCS#7 padding, AES-256-CTR, and a 32-byte SHA-256 tag.
- The game compresses with LZ4's default fast mode (hash table of 4,096 entries). `lib/lz4.mjs` reproduces it exactly, which is what lets the vault rebuild files byte for byte.

Header fields:

| Offset | Field |
|---|---|
| 0x08 | container kind (1 = story save) |
| 0x20 | time |
| 0x28 | UTF-16 title |
| 0x128 | slot name |
| 0x150 | autosave mark (0x10000) |
| 0x158 | completion % |
| 0x15C | slot index |
| 0x160 | joaat checksum (seed 0x4BF672ED) |

**Save body (JSAV).** It holds about 82 sections, each a JSON text. Keys are `$0x<joaat>`.
- **Field names are hashed exactly as written**, case kept: `Position`, `PlayerPed`, `relationshipScriptCap`.
- **Values that are names are lower-cased before hashing:** items, stat names, people.
- **Large int64 values** (row guids) need BigInt-safe parsing, because a plain `JSON.parse` rounds them.

**Known sections:**

| Section | What it holds |
|---|---|
| `0xd3f59a5e` | inventory |
| `0x0635cbd9` | stats |
| `0x22a87829` | PlayerCharacter |
| `0x9653b39d` | PlayerAppearance |
| `0xe528fe31` | `PlayerPed`: `Position {$x,$y,$z}`, `fHealth`, `fMaxHealth`, plus fields not named yet |

**Money** (`lib/money.mjs`, after save-garage's `money.py`). Money is `currency_cash` rows in money boxes (`slotid_currency_cash_container`) under an account.
- **Wallet:** on PC, a box under the account item `0x7b78a969` (in `slotid_banks`), holding one row in `slotid_currency_cash_20000`. The `moneyownednowpocket` and `moneyownednow` stats move with it.
- **Stash:** boxes under `property_storage`, $20,000 each. On PC a couple of those boxes hold small amounts in `slotid_currency` that the `moneyownednowstash` stat doesn't count; they are left alone.
- **Checking and savings:** `bank_checking` and `bank_savings`, with the ledgers in section `0x6296c122`.

## Credits and licence

- **The editor:** [Save Garage](https://github.com/NotHGM/save-garage) by NotHGM and the people it credits
  ([CREDITS-save-garage.md](CREDITS-save-garage.md)): the field map, the edit rules and the research behind them.
- **Slot files and companion layout:** ViceHex. **Format research:** Neon Tide.

GNU General Public License version 3 ([LICENSE](LICENSE)), with the additional terms in [NOTICE](NOTICE) for the
material from Save Garage. Grand Theft Auto VI is a trademark of Take-Two Interactive; Savit is a fan-made tool, not
made, approved or endorsed by Rockstar Games or Take-Two Interactive.
