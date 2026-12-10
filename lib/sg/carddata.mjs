// Port of NotHGM/save-garage engine/carddata.py (GPL-3.0, with the additional terms in NOTICE): the 480 collectible
// cards (GitHub #121, 1.55.0; a data module, no code). CARDS: [InfiniteCollectibles key, card item id, team, player,
// label] in collectibles2.CARDS order; the key is joaat('collectiblecards' + team + player + colour) and the item is the
// one the game puts in the pocket when the card is picked up. A team is one of the 18 card sets. TEAM_NAMES: the team
// as the page shows it. The tables are data/sg/carddata.json.
import { data } from './data.mjs';

const D = data('carddata');
export const TEAM_NAMES = D.TEAM_NAMES;
export const CARDS = D.CARDS;
