[SaVIt](../README.md) › [Docs](README.md) › Format notes

# Format notes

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
