# Changelog

Savit's versions, newest first. Each release on GitHub carries its section of this file.

## Unreleased

- The save editing engine of Save Garage, ported to JavaScript (`lib/sg`), so Savit edits what Save Garage edits.
- `savit.exe`: Savit in one file, Node included, built by the release workflow.
- `--version` and `--selftest`.

## 0.4.0

- Money: the safehouse stash, the checking account and Family Savings, with the money stats and the bank ledgers
  kept in step (a port of Save Garage's money editor).
- An empty wallet can be filled again (experimental): the game drops the cash entry when a character carries nothing.

## 0.3.0

- Renamed to Savit. Settings and the vault move from `%LOCALAPPDATA%\vi-save-manager` on their own.
- Edit the relationship (and an experimental override), the criminal profile's breaking points, every skill and the
  special meter.

## 0.2.0

- The vault: every save the game writes, kept as compact deltas in one SQLite file, restored byte for byte.
- Background capture, a timeline of checkpoints by play session, the save overview, the JSON explorer and Compare.
- Wallet and criminal profile edits.
