// Port of NotHGM/save-garage engine/garagepartswap.py (GPL-3.0, with the additional terms in NOTICE): where parts are
// mounted, for the Mod shop's "Parts from other cars" (garage.mjs PARTS FROM OTHER CARS; EXPERIMENTAL, not tested on a
// PS5). Generated from the game's own vehicle data and the 3D assets' skeletons (data/sg/garagepartswap.json).
// SLOTS: the mod editor's slots a part from another car may be fitted in; BONES: the mount bones (joaat hashes);
// MOUNTS: {bone indexes, 2 hex digits each: part words}; SKELETON: {model hash: a bit per BONES index, as hex}.
import { data } from './data.mjs';
import { memo, pymap } from './garagedata.mjs';

const BONES_HEX = '00e4706004fda34f06c9540d07c2e57e0861dab708fc3f2a0ca9c15a0cde2a7f0f19039f0f5c999613d3c7c3140b65ab155a7a9815c4ca9b'
  + '15f02ffc18098e411d4bd50d20773195212e3d3921bdc8142302a4b325b3524d2854db912864376d2878926929c760be2b8a3c092d4d6a9a'
  + '2f6b6d98304295fb30e625f532418394386f800c396e624f3ad4eb373c259a5141f75d23424c2de2437d1429440e6b79476b09b647fb14ca'
  + '4b34507e4d4ab90b4da1f5624f59e7e04fd8849e507105e151e4653c531001e3538b7cf2539467045427afc45592e28a5634399756b2bc92'
  + '592a3edb593aad555a3231215bd0c3d15c190fac5c8f60fa5db757695e7d27bc5f68406d6038a1d360b95fe8616a25be61e158456362ff18'
  + '6478ef7364ec0fed659da09b6618c71167146ffd67f45f156801c9cc70e8de627399c5be743bfcfa74c7646e7570e9f77605313f765dfbe8'
  + '79625ec47a101f547b3705477cbe434c7d7e933e7f1f789b80f8400f82526970828d32fc830b6bfd85e063f487b2cbec8ab882b48b908587'
  + '8cb816818d3125e78d48fd338dd5dac492ff970398303b0f997fdb449b7fc7c09f286043a3a4e94ea50d85d3a5d38850a738848ea95264a4'
  + 'a957636faa86c7f4ab0ca0ceab98d7faabd3a9bead5ab4deaf2fbcedb3360bb6b36debaeb3faa328b46da397b55e9119bab76e58bfe166fb'
  + 'c049c750c234f1b7c5632281c6009cc5c6736ec5caf199fccf2626b5cfcefd14d092eb41d13c8011d3b13826d3c10960d418625ed967dcae'
  + 'dbc21cd5e05d93d7e39e9b21e63010f4e76fcd7be7a4b1f5e89f6975e95f8b96ea7e96eeebce06dfef699daeefa0eeffefacc137f7df3bd4'
  + 'fa5b177dfdaf1947ff672181ff7c856afff8fc59';

export const SLOTS = memo(() => data('garagepartswap').SLOTS);
export const SLOT_SET = memo(() => new Set(SLOTS()));
export const BONES = (() => { const out = []; for (let k = 0; k < BONES_HEX.length; k += 8) out.push(parseInt(BONES_HEX.slice(k, k + 8), 16)); return out; })();
export const MOUNTS = memo(() => data('garagepartswap').MOUNTS);
export const SKELETON = memo(() => pymap('garagepartswap', 'SKELETON'));

function _mounts() {
  const out = new Map();
  for (const [key, x] of Object.entries(MOUNTS())) {
    const bones = new Set();
    for (let k = 0; k < key.length; k += 2) bones.add(BONES[parseInt(key.slice(k, k + 2), 16)]);
    for (let k = 0; k < x.length; k += 8) out.set(parseInt(x.slice(k, k + 8), 16), bones);
  }
  return out;
}
// {part word: Set of the bones it is fitted on}
export const MOUNT = memo(_mounts);

const knownCache = new Map();
// The mount bones model mh is known to have (a Set; empty for a model the 3D assets don't know).
export function known(mh) {
  let out = knownCache.get(mh);
  if (out) return out;
  const bits = BigInt('0x' + (SKELETON().get(mh) ?? '0'));
  out = new Set(BONES.filter((b, i) => (bits >> BigInt(i)) & 1n));
  knownCache.set(mh, out);
  return out;
}
