[Savit](../README.md) › [Docs](README.md) › Features

# What Savit does

## Keeps every save

The game (under the larp loader) keeps only the newest version of each slot: when it writes autosave v25, it deletes
v24. Savit watches the saves folder and copies each version into the vault the moment it's complete.

- **The playthrough strip** across the top shows every checkpoint, grouped by play session, with completion over time.
  Hover over a mark to see that save and click it to open it.
- **History** lists every checkpoint, newest first. Search titles, notes and places, filter by slot or kind, and
  restore, compare, explore, add a note or move to the trash. The arrow keys move, Enter opens, Delete trashes.
- **Restore** puts any checkpoint back into any slot, as the newest save or keeping its time, byte for byte.
- **Overview** shows what a save holds: each character's money, criminal profile, skills and inventory, the
  relationship, and where you stood on a map of your saves. Name a spot ("Safehouse") and saves near it show the name.

How the vault stores them: [How it works](HOW-IT-WORKS.md#the-vault).

## Edits anything in it

The **Edit** tab has an area for each part of the save. A change you make waits in the bar at the bottom; **Review and
apply** shows exactly what the edit will do, then makes every change in one go, with a checkpoint of the save first.
The toast's **Undo** puts it back. The queue is kept across a restart, and if the game saves in the meantime Savit says
so before you apply. **Copy to other saves** queues the same edits for other slots.

| Area | What you can change |
|---|---|
| Money | Both wallets (including a wallet the game emptied), the safehouse stash, the checking account up to its BuckMe tier (with +$100,000 and +$1,000,000), BuckMe pending deposits and Family Savings, with the money stats and the bank's ledger kept in step. Fixes for a bank an older Save Garage left: money stuck in Family Savings boxes made spendable, a bank past its own boxes brought back, and the BuckMe limit put back. Experimental: more than the safe maximum, in extra stacks or larger BuckMe deposits |
| Character | Criminal profile and breaking points, skills, the special meter, the relationship and its override, levels and growth |
| Weapons and ammo | Add weapons, fill ammo and consumables, attachments and tints, weapon gear |
| Wardrobe | Add clothes from the game's catalog, saved outfits, the Outfit editor (piece by piece, with share codes and your own photo of each outfit), wearing an item by hash, story hairstyles, the barber, tattoos and nails, and taking things back out |
| Garage | Add, replace, move and remove vehicles, mods and parts from other cars, Merge Cars (any car’s parts, from expcodes’ My Mods), plates, colours and liveries, police lights, share codes for a car, properties and the tracker |
| Completion | The 100% checklist: collectibles, activities, challenges and cheats, gyms, hobbies, robberies, side missions, gangs and more, with the 100% figure worked out the way the game does |
| World | Time, health and armour, the map's fog, where you load in (picked on a map of Leonida with the game's place names: drag, zoom, click to drop a marker), radio stations and phone contacts |
| Stats | Every stat in the save, with names |
| Save data | Any single value in the save, section by section, for what the other areas don't cover |
| Fix | Repairs, each offered only when the save shows the sign of it: an inventory another tool damaged, piercings left in her looks, and known story softlocks |

Edits Save Garage marks experimental are marked **Experimental** here too. Save Garage tests on PS5 saves; Savit runs
the same engine on PC saves and checks every edit by reading the save back.

Not ported from Save Garage, on purpose:

- **The online parts of PS5 and Xbox support:** GarlicSaves, PS5 pairing and Data Transfer, the Xbox cloud and the
  firewall helper, and the encrypted PS5 save images (`sdimg_…`), which only those services decrypt. The file side of
  it is here (below).
- **Languages.** Save Garage's page comes in 12 languages; Savit's is in English only for now. Its text is its own, so
  Save Garage's translations don't carry over.
- **Updates from inside the app.** Savit doesn't check for new versions; new releases are on GitHub.

## 3D views (off until you turn them on)

Settings, 3D views, turns on **View in 3D** for the cars in the Garage and the garments in the Wardrobe's clothing
list. The models are Save Garage's: NotHGM exports them from the game's files and hosts them at savegarage.dev, and
Savit loads them from there only while this is on. Off, Savit asks no other server for anything.

- **Cars** open in a showroom: the car's configuration closest to its record in the save, with its mods and livery,
  its paint, glass, chrome and tyres. Try any configuration and the game's paints for the model, and a high-detail
  version.
- **Garments** open on their own, in the colourway the item has, with a high-detail version where there is one.
- Drag or use the arrow keys to turn the model, the wheel or plus and minus to zoom, 0 to reset. The turntable stops
  when you drag, and doesn't start when the system asks for reduced motion.
- A preview only: nothing in a 3D view changes the save.
- Every model file is checked before it's shown, as Save Garage checks them: a glTF binary with everything inside it,
  nothing it can make the page load from anywhere else. The page's security policy names savegarage.dev only while 3D
  views are on.

Save Garage's 3D outfit editor (garments put on the character's body), its game-room backdrops, police light bars and
3D Workbench aren't here. Merge Cars lists every car's parts by slot instead.

## Saves from other platforms (experimental)

Save Garage opens saves from a PS5, an Xbox and the PC ports, and writes them back for each. Savit has the same, as
files on this computer: nothing is sent anywhere.

- **Open one** (Settings, Saves from other platforms): a decrypted PS5 save (`SARC0003`, `memory.dat`), the encrypted
  save file Garlic Manager gives from a jailbroken PS5, a GarlicSaves `chives.dat`, an Xbox `Save Game Data` or an
  Xbox cloud-save download (its `reconstructed/` or `wgs/` folder), a VIctory export or a `7952987A` backup, as a file or
  a zip. Savit lists the saves in it; **Add to the vault** makes each a checkpoint, and Restore puts it into any slot.
  A save that came in its container keeps the game's own encrypted bytes: only the container's version, checksum and
  integrity trailer change (PS5 and PC saves differ in nothing else). A decrypted save gets a header made for its slot.
- **Export…** on a slot or a checkpoint makes a file for another platform: the PS5 save file for Garlic Manager (the
  Autosave filled to its 2 MiB `memory.dat`), the decrypted save for tools that encrypt it for a PS5 again, the Xbox
  blobs, or the slot's folder for VIctory, Whiplash or another PC port. Pick the slot it goes to there. Saves for a PS5
  and the PC ports are dated now, so the game lists them as the newest.

Savit reads zips itself, with Save Garage's checks: no name that could leave its folder, no links, no encrypted
entries, nothing twice. A zip from Windows PowerShell 5's `Compress-Archive` joins folders with a backslash, which those
checks refuse; zip the folder with File Explorer, 7-Zip or PowerShell 7 instead. None of this is tested on the
platforms themselves by Savit, so keep the original of anything it replaces.

## Explore and compare

- **Explorer** shows every section of a save as a JSON tree, with the names of hashed keys where they are known.
- **Compare** diffs any two saves or checkpoints field by field. To find where something lives, checkpoint, do one
  thing in the game, save, and compare the two.
