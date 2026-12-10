[Savit](../README.md) › [Docs](README.md) › Running it

# Running Savit

## The Windows exe

Download `Savit-<version>-windows-x64.exe` from [Releases](https://github.com/matthax/savit/releases) and run it. It
starts in the background and opens http://localhost:5177 in your browser. Running it again just opens the page.

- Windows SmartScreen may say it doesn't know the app, because the exe isn't signed: click **More info**, then
  **Run anyway**. Each release lists the exe's SHA-256 in `SHA256SUMS.txt` if you want to check it.
- The exe is Node.js with Savit inside it ([Node's single executable applications](https://nodejs.org/api/single-executable-applications.html)),
  built from this repository by the release workflow.

## With Node.js

You need Node.js 22.15 or newer. Download `Savit-<version>-node.zip` from Releases (or clone this repository) and
double-click `start.cmd`, or run:

```powershell
node server.mjs --daemon --open
```

There are no dependencies: SQLite and zstd come with Node.

## Stopping and starting

Savit keeps running in the background so it can copy saves while you play. To stop it, go to **Settings** and click
**Stop the app**. To start it whenever you sign in to Windows, turn on **Start when I sign in to Windows** in Settings
(a shortcut in your Startup folder; turning it off removes it).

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
