// Port of NotHGM/save-garage engine/garagepolicevariants.py (GPL-3.0, with the additional terms in NOTICE): police looks
// for the Garage (garage.mjs POLICE VARIANTS): the game's own police standouts (its "Law & Order" set) and its police
// and emergency configurations (1.50.0). Research data by someasshole (the TwistIt handoff) and the game's own vehicle
// data (data/sg/garagepolicevariants.json). Each car is keyed by 'key' (a standout by its preset hash, a configuration
// by joaat("<model>_emergency_config_<n>")); parts are the game's, less the marker and the tracker words.
import { data } from './data.mjs';
import { memo } from './garagedata.mjs';

export const TRACKER_ITEMS = [0x2650b00f, 0x24532939];   // vehiclemod_advanced_tracker, vehiclemod_integrated_tracker
export const SIGNATURE_SHARE = 0.8;
export const VARIANTS = memo(() => data('garagepolicevariants').VARIANTS);
export const BY_KEY = memo(() => new Map(VARIANTS().map((v) => [v.key, v])));
export const BY_PRESET = memo(() => new Map(VARIANTS().filter((v) => v.preset !== null && v.preset !== undefined).map((v) => [v.preset, v])));

// The variants of a model, in the order above.
export const of_model = (modelHash) => VARIANTS().filter((v) => v.model === modelHash);

// The variant a record of the model is, by its own parts, or null: of the model's variants that have SIGNATURE_SHARE of
// their signature in the record, the one with the most of it there, then the largest share.
export function named(modelHash, words) {
  const have = new Set(words);
  let best = null, score = null;
  for (const v of of_model(modelHash)) {
    const sig = v.signature;
    const n = sig.filter((p) => have.has(p)).length;
    const sc = [n, n / sig.length];
    if (n >= SIGNATURE_SHARE * sig.length && (score === null || sc[0] > score[0] || (sc[0] === score[0] && sc[1] > score[1]))) { best = v; score = sc; }
  }
  return best;
}
