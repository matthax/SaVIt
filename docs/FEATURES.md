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
| Money | Both wallets (including a wallet the game emptied), the safehouse stash, the checking account and Family Savings, with the money stats and the bank's ledger kept in step |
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

- **3D views** of outfits and cars. Save Garage loads models exported from the game from its own website; Savit
  fetches nothing from anyone else's server. Merge Cars is here without them: Savit lists every car's parts by slot.
- **PS5 and Xbox plumbing:** console pairing, decryption, cloud sync and the firewall helper. Savit is for PC saves.

## Explore and compare

- **Explorer** shows every section of a save as a JSON tree, with the names of hashed keys where they are known.
- **Compare** diffs any two saves or checkpoints field by field. To find where something lives, checkpoint, do one
  thing in the game, save, and compare the two.
