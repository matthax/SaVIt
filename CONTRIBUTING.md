# Contributing to SaVIt

Thanks for helping. SaVIt changes saves people care about, so the rules are short and strict.

## Reporting a problem

- Use the [issue forms](https://github.com/matthax/savit/issues/new/choose): they ask for the version, how you run SaVIt
  (the exe or Node) and what you did, which is usually enough to find the cause.
- **Don't attach save files or `vault.db`.** If a save is needed, it will be asked for privately. Hide your Windows user
  name in screenshots of paths.
- SaVIt is a modified version of [Save Garage](https://github.com/NotHGM/save-garage). Report SaVIt's problems here, not
  to Save Garage: NotHGM doesn't make, check or support SaVIt.
- Nobody here will ask you to paste a command into PowerShell or download a "fix" from a comment. Download SaVIt only
  from this repository's [releases](https://github.com/matthax/savit/releases).

## Pull requests

- **One topic, small.** Larger changes are easier to agree on in an issue first. No unrelated reformatting.
- **Story mode only.** Nothing for GTA Online.
- **Edits match what the game writes.** A change that writes rows or values no game-written save has needs evidence from
  real saves, and is offered as experimental until it has been loaded in the game.
- **The engine follows Save Garage.** `lib/sg` is a port of Save Garage's engine, one module per Python module with the
  same names ([lib/sg/PORTING.md](lib/sg/PORTING.md)). A fix to its logic should say whether Save Garage has the same
  problem, so it can be reported there too.
- **Source only.** No prebuilt binaries, bundles or minified code. Releases are built by the release workflow.
- **No dependencies.** SaVIt runs on Node.js alone, and the page has no build step.
- **Code from other projects:** say where it comes from and under which licence, so its notice can be kept.

## Testing

```powershell
npm test
```

runs the engine tests (synthetic saves, plus your own saves read-only when it finds them), the money tests and the
self-test. Say in the pull request what you ran and, for a change to what SaVIt writes, whether you loaded an edited
save in the game. Tests never write to real saves: point the app at a copy (`--saves <copy>`) to try an edit.

## Licence

By contributing you agree that your contribution is licensed under the GNU GPL version 3, with the additional terms in
[NOTICE](NOTICE) where it touches material from Save Garage.
