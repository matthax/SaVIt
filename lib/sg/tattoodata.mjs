// Port of NotHGM/save-garage engine/tattoodata.py (GPL-3.0, with the additional terms in NOTICE), converted to
// data/sg/tattoodata.json by scripts/pydata.mjs. The tattoos the game's tattoo parlours sell, per character: Lucia 380
// (pool 3c360116), Jason 392 (pool 5552f91c). No body zone is stored with them.
//   TATTOOS: item id -> [character, name or null, style index into STYLES or null, design group, only on a parlour's
//     own list].
import { data } from './data.mjs';

const D = data('tattoodata');
export const POOLS = D.POOLS, STYLES = D.STYLES, UNNAMED = D.UNNAMED, TATTOOS = D.TATTOOS;
