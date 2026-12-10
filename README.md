# Savit

A save manager for GTA VI story saves on PC under larp. It copies every save the game writes into a compact vault, so you can go back to any point in your playthrough. It also shows what each save holds (money, criminal profile, relationship, skills, location, inventory and the raw data) and lets you edit it.

It runs locally in your browser. There's nothing to install beyond Node, and no dependencies.

## Start

You need [Node](https://nodejs.org) 22.15 or newer, which has SQLite and zstd built in.

Double-click `start.cmd`, or run:

```powershell
node server.mjs --daemon --open
```

- It starts in the background with no window and opens http://localhost:5177.
- Running it again only opens the page. After an update, running it replaces the older copy that is still running.
- To stop it, go to **Settings** and click **Stop the app**.
- To start it whenever you sign in to Windows, turn on **Start when I sign in to Windows** in Settings. That adds a shortcut to your Startup folder; turning it off removes the shortcut.

**Why it needs to run while you play:** larp keeps only the newest version of each slot. When the game writes autosave v25, it deletes v24. The app watches the saves folder and copies each version as soon as it is complete.

| Option | Default | Env |
|---|---|---|
| `--port <n>` | `5177` | `PORT` |
| `--data <dir>` | `%LOCALAPPDATA%\savit`: the vault, settings, your names and places, and the background log. A data folder from before the rename (`vi-save-manager`) moves here on its own. | `VI_DATA` |
| `--saves <dir>` | Found on its own: the most recently used `%LOCALAPPDATA%\<loader>\data\<id>\saves` that has story slots. You can also pick it in Settings. | `VI_SAVES` |
| `--open` | Opens the page in your browser. | |
| `--daemon` | Starts in the background, unless it is already running. | |

Without `--daemon` it runs in the terminal until you press Ctrl+C. To try things without touching the game, point `--saves` at a copy of the folder.

## What you get

- **The playthrough strip.** It runs across the top and shows every checkpoint, grouped by play session, with completion over time. Hover over a mark to see that save, and click it to open the save.
- **Slots.** There are 16 slots: Manual 1–15 and the Autosave.
  - **Continue** in the game loads whichever slot was saved last, and the sidebar marks that slot.
- **Save.** For one save, it shows:
  - **Money**, for each character: wallet, stash, bank, savings and money owned.
  - **Criminal profile:** the score, on a scale with the known tiers.
  - **Location:** where you stood and your health, plus a map of where each slot was saved.
    - You can name a spot, like "Safehouse". Saves within 75 m of it then show that name.
  - **Relationship** between Jason and Lucia, with the range the story allows right now.
  - **Skills** and the special meter, plus inventory.
- **History.** Every checkpoint, newest first, grouped by play session.
  - **Finding a save:** search titles, notes and places, or filter by slot and kind.
  - **Actions:** restore, open, see what changed since the slot's previous checkpoint, explore, add a note, or move to the trash.
  - **Keys:** the arrow keys move, Enter opens and Delete moves the selected checkpoint to the trash.
- **Edit.** For Jason and Lucia:
  - **Wallet:** 0 to 20,000. When a character carries nothing, the game drops the cash entry but keeps the wallet; an edit puts cash back in it (experimental).
  - **Stash** (the safehouse bed stash, shared): up to $20,000 per stash box, filling the boxes the game already made (experimental, as in save-garage).
  - **Checking** (BuckMe) and **Family Savings**, once the story has opened them: checking fills only its own boxes, in the game's order; savings adds the boxes it lacks. The money stats and the newest ledger entry move with them.
  - **Criminal profile:** the score (-100 to +4) and the breaking-points level (0 to 3). Above 0, that level can hold the tier whatever the score says.
  - **Skills:** raise any skill up to 99, one by one or all at once. Skills only go up.
  - **Special meter:** fill it.
  - **Relationship:** any value in the range the story allows right now. The **override** (experimental) also unlocks it and sets level 4; the game may reset it on load.
  - Each edit is re-parsed and compared, so only the intended values change.
- **Explorer.** Shows every section of a save as a JSON tree, plus the stats table.
  - Hashes show names from `data/names.txt` plus any you add in the app. Add guesses one per line; each one shows up once its hash matches.
- **Compare.** A field-by-field diff of any two saves or checkpoints, with stat names.
  - To find where something lives: take a checkpoint, do one thing in the game, save, then compare the two.

## The vault

All checkpoints live in one SQLite file, `vault.db`, in the data folder.

- **Small.** Each checkpoint stores the save's decrypted data, compressed with zstd. The compression uses a recent full copy from the same playthrough (a keyframe) as its dictionary.
  - A typical autosave takes 5 to 30 KB instead of 300 KB.
  - In a test with 3,000 saves, the vault was about 8% of the saves' size.
- **Exact.** A restore rebuilds the game's file byte for byte, with the same LZ4 compression the game uses and the same padding, encryption, checksum and tag.
  - Every checkpoint is checked by SHA-256 when it is stored and again when it is restored.
  - Some saves don't rebuild exactly, for example ones written by other tools. Those are kept as the original file.
- **Fast with thousands of saves.**
  - Each checkpoint carries a small summary (money, profile, place), so lists never need to decode a save.
  - The History list only draws the rows on screen.
  - With 1,500 checkpoints, the full list loads in about 20 ms.
- **Stored once.** Identical saves are only kept once.
- **Safe to interrupt.** Writes are transactions, using WAL and `synchronous=FULL`.
- **Nothing is deleted behind your back.**
  - **Thin out** moves all but the newest N auto checkpoints of each slot to the trash.
  - A note protects a checkpoint from Thin out. So does being yours, an edit, a restore or an import.
  - **Empty trash** is the only thing that deletes anything for good.
- **Import.** Settings can import every story save under a folder, such as old backups or loose files.

## Safety

- **The game must be closed to write.** Edits and restores to the live folder are refused while `larp.exe` runs, because the game would overwrite them. Reading and capture work while the game runs.
- **Every write is a new version.** larp loads the highest complete `v<N>` of a slot and deletes older ones, so a write is never in place:
  1. The file is written to `v<N+1>.new`.
  2. It is renamed to `v<N+1>`, the way larp commits.
  3. It is read back and verified: header checksum, tag, padding, sizes and companion file.
- **Checkpoints are the rollback.** A checkpoint is taken before every write, so there is always a copy of what was replaced.
- **Local only.**
  - The server listens on 127.0.0.1 only and rejects any other Host header.
  - Requests that change anything need an `x-vi: 1` header, so a web page can't drive it.
- **Game files are never touched.** Only the saves folder and the data folder are written.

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

## Tests

The tests only read the folder you give them. The vault test uses a throwaway vault in your temp folder.

```powershell
node test/selftest.mjs <saves folder>
```

```powershell
node test/edits.mjs <slot version folder>
```

```powershell
node test/vault.mjs <folder with saves>
```

```powershell
node test/money.mjs
```

- **selftest:**
  - decode and verify;
  - companion, manifest and folder names that match the game's;
  - encode round trip;
  - exact rebuild;
  - reseal.
- **edits:** every edit (wallet, refilling an empty wallet, stash, profile, breaking points, relationship and its override, skills, meter) changes only what it should, and out-of-range values are refused.
- **money:** checking, savings, wallets and their stats and ledgers on small synthetic saves, so it needs no game files.
- **vault:**
  - dedupe;
  - byte-exact restore of every save;
  - notes, trash and garbage collection.

## Credits

- **Field map, edit rules and rebuild rules:** [NotHGM/save-garage](https://github.com/NotHGM/save-garage) (GPL-3.0), the PS5 save editor. Keep this project GPL-3.0-compatible if you share it.
- **Slot files and companion layout:** ViceHex.
- **Format research:** Neon Tide.

## License

GPL-3.0 or later. See [LICENSE](LICENSE).
