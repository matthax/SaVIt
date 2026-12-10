// Port of NotHGM/save-garage engine/cheatdata.py (GPL-3.0, with the additional terms in NOTICE): GTA VI's 62 story-mode
// cheats, data for challenges.read_cheats and challenges.apply_cheats. 61 of the 62 rows (name, unlock id, tracker id,
// buttons) are from EizoVoid's GTA-VI-61-CheatCodes-Unlocker (GPL-3.0, cheats.csv at commit 69df6155, tested by its
// author on a PS5); the 62nd, Super Jump, uses unlock_cheat_player_jump_super (0x5469bc9c).
//   * unlock id: the cheat's entry in the save's unlock lists (sections 6df5d2cf and 7f587594); the game unlocks a cheat
//     by setting bit 2 (UNLOCKED) of its state.
//   * tracker id: the cheat's record in challenge set d6d53427.
//   * buttons: the D-pad sequence (phone up, hold L1 + R1, press the sequence).
// STORY_MARKER is the story unlock marker in the same lists (state 0 before the story ends, 15 after).
// The table is data/sg/cheatdata.json (scripts/pydata.mjs); challenges.mjs reads the same file.
import { data } from './data.mjs';

const D = data('cheatdata');
export const UNLOCKED = D.UNLOCKED;
export const STORY_MARKER = D.STORY_MARKER;
export const CHEATS = D.CHEATS;
