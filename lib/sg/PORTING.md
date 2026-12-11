# lib/sg: the save-garage engine, in JavaScript

`lib/sg` is a port of the engine of [Save Garage](https://github.com/NotHGM/save-garage) by NotHGM (GPL-3.0, with
the additional terms in its NOTICE, which SaVIt keeps: see `NOTICE` at the root). Each `engine/<name>.py` becomes
`lib/sg/<name>.mjs`, with the same function and constant names, so a module ports line for line and a later
save-garage change can be followed by diffing the Python.

SaVIt runs on plain Node (22+) with no dependencies. Keep it that way: no npm packages, no build step for the library.

## Layout

| Python | JavaScript |
|---|---|
| `engine/<name>.py` (logic) | `lib/sg/<name>.mjs` |
| `engine/<name>.py` (generated data tables) | `data/sg/<name>.json`, written by `node scripts/pydata.mjs <name>.py data/sg/<name>.json`, read with `data('<name>')` from `lib/sg/data.mjs` |
| `tests/test_<x>.py` | `test/sg/<x>.test.mjs` (`node:test` + `node:assert/strict`) |
| `tests/synth.py` | `test/sg/synth.mjs` |

Run the tests with `node --test "test/sg/*.test.mjs"` (or one file). `test/sg/real.mjs` gives the real saves on this
computer (`SAVIT_SAVES` or the larp loader's folder) for read-only checks; tests that need them skip when there are
none, as on CI. Never write to a real save from a test: every edit stays in memory.

## Conventions

- **Section text is a latin1 string**: one char per byte, so string offsets are byte offsets, exactly like Python's
  `bytes`. Readable text inside the JSON (an outfit name, a plate) is UTF-8: `utf8(s)` decodes it, `latin1(s)` encodes
  a readable string for writing. `b'...'` literals become plain strings.
- **A save is a Buffer** (the decrypted JSAV). `read(b)` returns a plain object (JSON-safe: no BigInt, no Map, no Set
  in what a read returns, since it goes to the page as JSON). `apply(b, choice)` returns `[newBuffer, log]`.
  Return the same Buffer object when nothing changed (as Python returns `b`).
- **Integers past 2^53** (row Guids, ParentGuids) are BigInt. `money._inventory` gives `guid` and `parents` as BigInt
  always; every other column is a Number as written. `loads()` (py.mjs) keeps big integers exact. Never mix BigInt and
  Number in arithmetic or in a `Set`/`Map` key: `5n !== 5`. Use `big()` to compare, `String(x)` to write.
- **Errors**: `throw new fl.FeatureError('code', detail)` / `new money.SaveError('code')`; the code is `e.code` (and
  `e.message`). Keep the Python codes (`layout_changed`, `stale_item`, `not_allowed`, `item_limit`, ...).
- **Names**: keep the Python names (`_inventory`, `RowBatch.add_row`, `item_cap`). Modules import each other as
  `import * as guns from './guns.mjs'`, as Python does `import guns`.
- **Cycles**: many modules import each other. ES modules allow it only when the other module's exports are used inside
  functions, not while the module is first evaluated. A top-level constant built from another lib/sg module's export
  becomes a function or a lazy getter (`let X; const X_ = () => (X ??= ...)`).
- **Data**: generated tables live in `data/sg/*.json` and load lazily via `data()`. Python dict keys that are ints
  become decimal strings, tuple keys become their JSON array text (`'["a",1]'`); tuples and sets become arrays;
  integers past 2^53 become `{"$big": "digits"}` (`bigOf()`). `pydata.mjs` lists what it couldn't evaluate (a
  comprehension, a def) under `__skipped__`: do those in JS, in the module that uses the table.

## Python to JavaScript pitfalls

- Import cycles: Python imports lazily, ES modules don't. A module may use another's exports at load time
  (`class X extends money.SaveError`, a table built from another module's constant) only if that module doesn't import it
  back. Otherwise use the other module inside functions. Whether a cycle fails depends on which module loads first, and
  savit.exe loads them in another order than the disk: `test/sg/imports.test.mjs` loads each module first to catch it.
- `dict` with int or tuple keys: `Map` (string-keyed objects reorder integer-like keys). `tkey(a, b)` makes a tuple key.
- `x & 0xffffffff`: `u32(x)`; signed 32-bit: `i32(x)`. `'%08x' % x`: `fl.hexid(x)`. `'%.6f' % v`: `fmt6(v)`.
- `//` is `Math.floor(a / b)`; `%` with a negative left side differs (`((a % b) + b) % b`). `round()` rounds half to even.
- `bytes.index` / `rindex` / `find` / `count` with start and end: `index`, `rindex`, `find`, `rfind`, `count` in py.mjs.
- `int(tok)`: `pint(tok)`; `json.loads`: `loads`; `json.dumps(x, separators=(',', ':'))`: `dumps`.
- `struct.pack/unpack`: Buffer methods; float32 rounding: `f32` (`Math.fround`).
- `sorted()` is stable and compares tuples element by element; JS `sort()` needs a comparator (numbers sort as strings
  without one).
- `re` on bytes: a JS RegExp on the latin1 string; use the `y` flag with `lastIndex` for `pattern.match(t, pos)`.
- `str.split()` with no argument splits on runs of whitespace and drops empties.
- Truthiness: Python treats `0`, `''`, `[]`, `{}` and `None` as false; JS treats `[]` and `{}` as true.

## A module, step by step

1. Read the whole Python module and its tests. Convert its data modules with `scripts/pydata.mjs`.
2. Port it to `lib/sg/<name>.mjs`: a header with `// Port of NotHGM/save-garage engine/<name>.py (GPL-3.0, with the
   additional terms in NOTICE)` and a short summary of what it reads and writes, then the code, top to bottom.
3. Port its tests from `tests/test_*.py` to `test/sg/<name>.test.mjs`, the synthetic saves included, and add a
   read-only check against the real saves (`realSaves()`): `read()` works on each and `apply()` with a typical choice
   gives a save whose sections still parse and whose other sections are byte for byte the same.
4. `lib/sg/gyms.mjs` and `test/sg/gyms.test.mjs` are the worked example.
