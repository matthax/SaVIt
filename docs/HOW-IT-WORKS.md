[SaVIt](../README.md) › [Docs](README.md) › How it works

# How it works

## Safety

- **The game must be closed to write.** Edits and restores to the game's folder are refused while `larp.exe` runs,
  because the game would overwrite them. Capture and reading work while it runs.
- **Every write is a new version.** larp loads the highest complete `v<N>` of a slot, so a write is never in place: the
  file goes to `v<N+1>.new`, is renamed to `v<N+1>` the way larp commits, then read back and verified (header checksum,
  tag, padding, sizes and companion file).
- **Checkpoints are the rollback.** One is taken before every write.
- **Local only.** The server listens on 127.0.0.1, rejects other Host headers, and needs an `x-vi: 1` header for
  anything that changes something, so a web page can't drive it.
- **Game files are never touched.** SaVIt writes only to the saves folder and its own data folder.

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

The save format itself is in [Format notes](FORMAT.md).
