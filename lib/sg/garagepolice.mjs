// Port of NotHGM/save-garage engine/garagepolice.py (GPL-3.0, with the additional terms in NOTICE). The police part
// lists and the Tempesta rows are adapted from Neon Tide (NeonTideVI/neon-tide, neon-save-editor/src/builds.rs POLICE and
// MOD_ROWS, vehicles.rs SERVICE), Copyright the Neon Tide contributors, GNU GPL-3.0-or-later.
// Police looks for the Garage: the game's own patrol-car parts on a normal car (used by garage.mjs; tested on the
// owner's PS5, 1.45.0). Only models with both a police part list here and a model in garagedata.MODELS are offered (the
// Tempesta and the '19 Buffalo); the police build (police spec) is not offered. POLICE_ITEMS names a police car the game
// parked (0x4e72e665 is the Gauntlet Hellfire's police spec item). Data: data/sg/garagepolice.json.
import { data } from './data.mjs';
import { memo, pymap } from './garagedata.mjs';
import { joaat } from './money.mjs';

const N = 'garagepolice';
export const POLICE_MODELS = memo(() => data(N).POLICE_MODELS);
export const _POLICE_PARTS = memo(() => pymap(N, '_POLICE_PARTS'));
export const _MOD_ROWS = memo(() => pymap(N, '_MOD_ROWS'));
// two unnamed parts in every police list Neon Tide read and in no civilian build
export const POLICE_MARKERS = [0xbae6a806, 0xe98f6ca0];
// the roof light bars the game's own police and emergency configurations use (garage.mjs LIGHTS AND SIREN)
export const ROOF_BARS = [
  [0x5d95d924, 'cmn_siren_roofbar1_01'],
  [0xb7ec0dd7, 'cmn_siren_roofbar1_02'],
  [0x60199928, 'cmn_siren_roofbar1_02_tinted_rb'],
  [0xe858eeb0, 'cmn_siren_roofbar1_03'],
  [0x2d16f82b, 'cmn_siren_roofbar1_05'],
];
export const ROOF_BAR_BY_HASH = new Map(ROOF_BARS);

// joaat of the lower-case name (the game's own hash)
export const _joaat = (s) => joaat(String(s).toLowerCase());

// {item hash: model name} of each model's police spec item (vehiclespec_<model>_police_spec_item)
export const POLICE_ITEMS = memo(() => new Map(POLICE_MODELS().map((m) => [_joaat(`vehiclespec_${m}_police_spec_item`), m])));
// the models with a police or emergency spec (and the Ambulance and Pumper, whose configurations are emergency ones)
export const POLICE_MODEL_HASHES = memo(() => new Set([...POLICE_MODELS().map(_joaat), ...['ambulance', 'firetruk2'].map(_joaat)]));

// The patrol car's part list of a model (32-bit part hashes, as the game lists them), or null.
export const police_parts = (modelHash) => _POLICE_PARTS().get(modelHash) ?? null;
// The rows [item, slot, equipped] a game-made car of the model has under it, where they are known, or null.
export const mod_rows = (modelHash) => _MOD_ROWS().get(modelHash) ?? null;
