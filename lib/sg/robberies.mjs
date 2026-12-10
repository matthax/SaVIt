// Port of NotHGM/save-garage engine/robberies.py (GPL-3.0, with the additional terms in NOTICE): the robbery lines of
// the 100% checklist (BANK JOBS / PAYDAY LOAN JOBS / SMASH 'N' GRABS / STICK UPS FULLY COMPLETED, VAULTS HIT) and the
// Robberies page's CONVENIENCE STORES / LIQUOR STORES: LOCATIONS FULLY HIT. Reads Discovery 940e954d FlagState
// [{Name, StateFlags}] (0x80000 hit, 0x80 fully hit, 0x200 registers, 0x400 safe, 0x800 vault) and the stats 0635cbd9
// (85209c63.<type>, robbedvaultsunique / robbedtillsunique / robbedsafesunique, owner story000). apply() sets those
// bits on the chosen locations (appending a FlagState entry where there is none) and moves the per-type, line and
// 100% counters by the number newly flagged, then the overall figure. Fast food joints, kiosks, delis and gun shops
// are read only.
import * as checklist from './checklist.mjs';
import * as fl from './featurelib.mjs';

export const FEATURE = 'robberies';
export const SEC_DISC = 0x940e954d;                   // Discovery
export const K_FLAGSTATE = fl.key('FlagState'), K_NAME = fl.key('Name'), K_FLAGS = fl.key('StateFlags');
export const FULLYHIT = 0x85209c63;                   // stats base behind 'LOCATIONS FULLY HIT' (name not cracked)
export const TP = 'totalprogressmade';
export const HIT = 0x80000, FULL = 0x80, TILLS = 0x200, SAFE = 0x400, VAULT = 0x800;
export const NEW_FLAGS = HIT | FULL;                  // 0x80080
export const JOB_FLAGS = HIT | FULL | TILLS | SAFE;   // 0x80680: banks and payday loan stores, as the game fully hits them

// type: [stats qualifier, line counter qualifier, label]
export const TYPES = {
  fleeca: ['fleecabanklocations', 'bankrobbery', 'Fleeca banks'],
  lombank: ['lombankbankrobberylocations', 'bankrobbery', 'Lombanks'],
  shorefront: ['shorefrontbankrobberylocations', 'bankrobbery', 'ShoreFront banks'],
  otherbank: ['otherbankrobberylocations', 'bankrobbery', 'Other banks'],
  payday: ['paydayloanrobberylocations', 'paydayloanrobbery', 'Payday loan stores'],
  jewelry: ['jewelrystorerobberylocations', 'smashngrabsrobbery', 'Jewelry stores'],
  pawn: ['pawnstorerobberylocations', 'smashngrabsrobbery', 'Pawn shops'],
  convenience: ['conveniencestorerobberylocations', 'holdupsrobbery', 'Convenience stores'],
  liquor: ['liquorstorerobberylocations', 'holdupsrobbery', 'Liquor stores'],
};
export const BANK_TYPES = ['fleeca', 'lombank', 'shorefront', 'otherbank'];
export const JOB_TYPES = [...BANK_TYPES, 'payday'];     // fully hit with registers and safe taken (JOB_FLAGS)
// Counted by the game without a FlagState entry (the story's stick-up montage): type -> [location, label]
export const MONTAGE = { fastfood: [0x04ceda3c, "Hank's Waffles"] };
// Up to 1.45.0 Dutch Courage was an inferred convenience store (see _dc_miscounted)
export const DUTCH_COURAGE = 0xcbcf59dd;
// Types read but never written
export const OTHER_TYPES = {
  deli: ['delistorerobberylocations', null, 'Delis'],
  ammunation: ['ammunationrobberylocations', null, 'Gun shops'],
  kiosk: ['conveniencestorerobberylocations', null, 'Kiosks'],
  // counted on STICK UPS, but the game's value for a fully hit joint isn't known
  fastfood: ['fastfoodjointrobberylocations', 'holdupsrobbery', 'Fast food joints'],
};
export const ALL_TYPES = { ...TYPES, ...OTHER_TYPES };

// checklist line -> [counter base, the per-type qualifiers it is the sum of]
export const _BANK_QUALS = BANK_TYPES.map((t) => TYPES[t][0]);
export const LINE_SUMS = {
  bankjobs: [FULLYHIT, _BANK_QUALS],
  paydayloans: [FULLYHIT, [TYPES.payday[0]]],
  smashngrabs: [FULLYHIT, [TYPES.jewelry[0], TYPES.pawn[0]]],
  vaults: ['robbedvaultsunique', _BANK_QUALS],
};
// STICK UPS: convenience + liquor + fast food, and possibly the types that are 0 in every game-written save (a range)
export const STICKUP_TYPES = ['convenience', 'liquor', 'fastfood'];
export const STICKUP_SURE = STICKUP_TYPES.map((t) => ALL_TYPES[t][0]);
export const STICKUP_MAYBE = ['delistorerobberylocations', 'ammunationrobberylocations', 'electronicsstorerobberylocations',
  'barrobberylocations', 'barberrobberylocations', 'tattoorobberylocations', 'atmrobberylocations'];

// key: [label, total, counter [base, qualifier], percent qualifier or null, types, where it is shown]
export const LINES = {
  bankjobs: ['BANK JOBS FULLY COMPLETED', 22, [FULLYHIT, 'bankrobbery'], 'bankrobbery', BANK_TYPES, '100% checklist'],
  paydayloans: ['PAYDAY LOAN JOBS FULLY COMPLETED', 7, [FULLYHIT, 'paydayloanrobbery'], 'paydayloanrobbery', ['payday'], '100% checklist'],
  smashngrabs: ["SMASH 'N' GRABS FULLY COMPLETED", 34, [FULLYHIT, 'smashngrabsrobbery'], 'smashngrabsrobbery', ['jewelry', 'pawn'], '100% checklist'],
  stickups: ['STICK UPS FULLY COMPLETED', 50, [FULLYHIT, 'holdupsrobbery'], 'holdupsrobbery', ['convenience'], '100% checklist'],
  vaults: ['VAULTS HIT', 8, ['robbedvaultsunique', 0], 'bankvaultrobbed', [], '100% checklist'],
  convenience: ['CONVENIENCE STORES: LOCATIONS FULLY HIT', 72, [FULLYHIT, 'conveniencestorerobberylocations'], null, ['convenience'], 'Robberies page'],
  liquor: ['LIQUOR STORES: LOCATIONS FULLY HIT', 14, [FULLYHIT, 'liquorstorerobberylocations'], null, ['liquor'], 'Robberies page'],
};
export const LINE_ORDER = ['bankjobs', 'paydayloans', 'smashngrabs', 'stickups', 'vaults', 'convenience', 'liquor'];

// [location hash = stats qualifier = FlagState Name, type, label, cracked qualifier name or null, flags]
// 'large' / 'small' from the game's own description of each bank; 'inferred' = type taken from the total.
export const LOCATIONS = [
  [0xf11a988d, 'fleeca', 'Fleeca - Downtown', 'bank_dn_20_sg10608', ['large']],
  [0x7766a407, 'fleeca', 'Fleeca - Key Lento', null, ['small']],
  [0x2b180578, 'fleeca', 'Fleeca - Ocean Beach', 'bank_sb_17_sg8334', ['small']],
  [0x6f955edd, 'fleeca', 'Fleeca - Ocean Beach', 'bank_sb_32_sg8335', ['large']],
  [0x0c2f516b, 'fleeca', 'Fleeca - Peacock Bay', 'bank_ds_22_sg10610', ['large']],
  [0x22c7ce5a, 'fleeca', 'Fleeca - Tequesta', 'bank_ds_09_sg8333', ['small']],
  [0xb23735cd, 'fleeca', 'Fleeca - VCIA', 'bank_ss_29_sg10611', ['large']],
  [0x1566072a, 'fleeca', 'Fleeca - Washington Beach', 'bank_nb_23_sg10606', ['large']],
  [0x7e8e1a62, 'lombank', 'Lombank - Bayside', null, ['large']],
  [0xc55cca6c, 'lombank', 'Lombank - Downtown', 'bank_dn_27_sg10875', ['large']],
  [0x1dcac6d7, 'lombank', 'Lombank - Ocean Beach', 'bank_sb_47_sg11215', ['small']],
  [0x4e0ef11d, 'lombank', 'Lombank - Ocean Beach', 'bank_sb_31_sg11197', ['large']],
  [0xe9f95df9, 'lombank', 'Lombank - Ocean Beach', null, ['large']],
  [0x9daaa2f6, 'lombank', 'Lombank - Peacock Bay', 'bank_ds_26_sg10927', ['small']],
  [0xa1eac464, 'shorefront', 'ShoreFront - Ambrosia', 'bank_tw3_12_sg10616', ['small']],
  [0x07b6e194, 'shorefront', 'ShoreFront - Downtown', 'bank_dn_25_sg10867', ['small']],
  [0x03aa7058, 'shorefront', 'ShoreFront - Ocean Beach', 'bank_sb_47_sg10615', ['large']],
  [0xe5ca5fc6, 'shorefront', 'ShoreFront - Ocean Beach', 'bank_sb_27_sg5522', ['small']],
  [0x2b79e9b6, 'shorefront', 'ShoreFront - Rockridge', 'bank_sn_36_sg10609', ['small']],
  [0xed362a35, 'shorefront', 'ShoreFront - Watson Bay', 'bank_tw7_12_sg10607', ['small']],
  [0xa973392d, 'otherbank', 'Druthers State Bank', null, ['large']],
  [0x9b0e2588, 'otherbank', 'Gibson Brothers Bank', null, ['large']],
  [0xb0246bc1, 'payday', 'Cash Flow', 'loan_tw10_05e_sg10566', []],
  [0xd5b94534, 'payday', 'Payday Loans Store - Little Cuba', 'loan_ss_10_sg11289', []],
  [0xedde6d45, 'payday', 'Payday Loans Store - Rockridge', 'loan_sn_29_sg11266', []],
  [0xbf67d280, 'payday', 'Payday Loans Store - Southside', 'loan_ss_60_sg11340', []],
  [0x0f8eecb0, 'payday', 'Payline Loans 247', null, []],
  [0xf81da5ed, 'payday', 'Quick Buck - Hamlet', 'loan_tw2_24_sg11419', []],
  [0xc3119f9e, 'payday', 'Quick Buck - La Perle', 'loan_sn_08_sg11241', []],
  [0xbecb39d8, 'jewelry', 'All That Glitters', 'jewelry_dn_05b_sg10829', []],
  [0x58cf004b, 'jewelry', 'Ayoka Jewelers', null, []],
  [0x0179139d, 'jewelry', 'Blanc & Giroux', 'jewelry_nm_01b_sg11097', []],
  [0xffb6d4a4, 'jewelry', 'Brilliant Cuts', 'jewelry_tw5_06_sg11463', []],
  [0x89602855, 'jewelry', 'Covgari', 'jewelry_nm_02_sg11100', []],
  [0x47cc4c94, 'jewelry', 'Crown Jewels', 'jewelry_id_23c_sg79859', []],
  [0xcbac4a98, 'jewelry', 'Donovan Banks & Co.', 'jewelry_ds_23_sg10926', []],
  [0xb349f375, 'jewelry', 'ICEGEM Diamonds & Watches', 'jewelry_dn_21_sg10862', []],
  [0x16ac21b3, 'jewelry', 'Kowalski', 'jewelry_nb_lel_02_sg11049', []],
  [0x32ebec61, 'jewelry', 'Legendary Custom Jewelry', 'jewelry_sb_27_sg5515', []],
  [0x66a032cd, 'jewelry', "Marshal's", 'jewelry_nb_57_sg11089', []],
  [0xcaa6518e, 'jewelry', 'Peacock', 'jewelry_dn_05b_sg10828', []],
  [0xbc9492c2, 'jewelry', 'Plush', 'jewelry_ds_09_sg10905', []],
  [0x6a9ef610, 'jewelry', 'Richardson Jewelry & Diamonds', 'jewelry_dn_20_sg10855', []],
  [0xf9dbbf07, 'jewelry', 'Rococo Rich', 'jewelry_sb_11_sg11168', []],
  [0x428c8127, 'jewelry', 'Roval Jewelry', 'jewelry_nm_02_sg11099', []],
  [0x827f773c, 'jewelry', 'Skala', 'jewelry_nb_lel_02_sg11063', []],
  [0xdf2db5c7, 'jewelry', 'The Jewelry Place', 'jewelry_id_23c_sg79910', []],
  [0xa392952e, 'jewelry', "The Siren's Chest", 'jewelry_ky_24_sg10996', []],
  [0xf96c2437, 'jewelry', 'Victoria Lee Jeweler', 'jewelry_tw4_21_sg11453', []],
  [0x623f0093, 'pawn', 'Avery Pawn', 'pawn_tw10_05e_sg10560', []],
  [0xb57115fe, 'pawn', "Buck's Jewelry & Pawn", 'pawn_tw10_02c_sg10564', []],
  [0x76ec4459, 'pawn', 'Casa de Empeño', 'pawn_sb_03_sg11161', []],
  [0x37e744ca, 'pawn', 'Dorado Pawn Shop', 'pawn_sn_44_sg11279', []],
  [0x2d638f9a, 'pawn', 'Down Town Pawn', 'pawn_nm_24_sg11138', []],
  [0xe5454bee, 'pawn', "Ernesto's Pawn", 'pawn_ss_60_sg11341', []],
  [0xd28cd5fa, 'pawn', 'Fast Cash', null, []],
  [0xb2660dd9, 'pawn', 'Florence & Co.', null, []],
  [0x21d99007, 'pawn', 'Hamlet Pawn', 'pawn_tw2_24_sg11420', []],
  [0xe88ce2b2, 'pawn', 'Joyeria Empeños', 'pawn_ss_67_sg11345', []],
  [0x77f44c32, 'pawn', 'Pawn City', 'pawn_ss_31_sg11310', []],
  [0x3f25767f, 'pawn', 'Pawn Stash', 'pawn_sn_08_sg11240', []],
  [0x20d8b5db, 'pawn', 'Timeless Peculiars', 'pawn_tw7_19_sg11491', []],
  [0xffe1c6ce, 'pawn', 'Vice City Pawn', 'pawn_nm_19_sg11134', []],
  [0x4d08abbc, 'pawn', 'White Sand Jewelry Pawn', 'pawn_sn_27_sg11265', []],
  [0x59124834, 'convenience', '247 - Bayside', 'convenience_nm_08_sg11118', []],
  [0xe60a0b3d, 'convenience', '247 - Belville', 'convenience_lo_spl_07_sg81513', []],
  [0x0bab32ce, 'convenience', '247 - Downtown', 'convenience_dn_11_sg10842', []],
  [0x45bb24f9, 'convenience', '247 - Emerald Springs', 'convenience_lo_orc_02_sg10713', []],
  [0x31211e9a, 'convenience', '247 - Hamlet', 'convenience_tw2_10_sg10711', []],
  [0xaee411c4, 'convenience', '247 - Key Lento', 'convenience_ky_28_sg10999', []],
  [0x02ac6134, 'convenience', '247 - Millport', 'convenience_nb_tpk_05_sg70889', []],
  [0x6b1d9c99, 'convenience', '247 - Ocean Beach', null, []],
  [0xffb926cb, 'convenience', '247 - Port Gellhorn', 'convenience_tw10_04_sg10553', []],
  [0xcb1a5297, 'convenience', '247 - Waning Sands', 'convenience_nb_lel_01_sg81524', []],
  [0xb250c982, 'convenience', '247 - Washington Beach', 'convenience_nb_02_sg11066', []],
  [0x2b95adf0, 'convenience', '247 - West Kalaga', 'convenience_fh_shl_05_sg84236', []],
  [0xfaec63b5, 'convenience', '247 - West Vice-Dale County', 'convenience_ma_cnw_02_sg10715', []],
  [0x779f8d42, 'convenience', 'Alpha Convenience Store - Belville', 'convenience_tw5_12b_sg81520', []],
  [0xb1b87b00, 'convenience', 'Alpha Convenience Store - Gellhorn', 'convenience_lo_int1_02_sg13176', []],
  [0xf2f92fff, 'convenience', 'Blessed Food Market', 'convenience_sn_20_sg11257', []],
  [0xd62ec2ce, 'convenience', 'Bunch Farms Country Store', null, []],
  [0x22a6e5a1, 'convenience', 'Cane Grocery', 'convenience_tw3_12_sg10712', []],
  [0xd146b65b, 'convenience', "Dale's Shopwell", null, []],
  [0xd8e7cb0b, 'convenience', 'Delgado & Sons', 'convenience_id_20_sg10959', []],
  [0x69fddb54, 'convenience', 'Eager Beaver Express', null, []],
  [0x90c3765c, 'convenience', 'Emerald Springs Country Store', null, []],
  [0x9adfda57, 'convenience', "Emilio's Auto Center Food Store", 'convenience_sn_44_sg11278', []],
  [0x975d27c5, 'convenience', 'Globe Oil Food Center - Crosstown', 'convenience_nm_36_sg10719', []],
  [0xd55baccd, 'convenience', 'Globe Oil Food Center - Hamlet', 'convenience_tw2_11_sg10726', []],
  [0x4ce53748, 'convenience', "Huck's Pump N Go", 'convenience_fh_shl_01_sg70901', []],
  [0xc79987f5, 'convenience', "Hugo's Quick-Mart", 'convenience_sn_35_sg11270', []],
  [0x63149819, 'convenience', "Jim's Mini Mart", 'convenience_tw7_08_sg11479', []],
  [0x4647837b, 'convenience', 'LTD Food Mart - Capri', 'convenience_tw4_14_sg10727', []],
  [0x9b4c698d, 'convenience', 'LTD Food Mart - Hamlet', 'convenience_tw2_05_sg10725', []],
  [0x6f2e2636, 'convenience', 'LTD Food Mart - Ocean Beach', 'convenience_sb_31_sg11198', []],
  [0x5ff9fcd3, 'convenience', 'Leonida Key Lento Mini Mart', 'convenience_ky_46_sg11013', []],
  [0x9d630954, 'convenience', 'Leonida Truck Stop', 'convenience_tw2_03_sg10724', []],
  [0x7f6f79ad, 'convenience', 'Poppers Convenience Store', 'convenience_tw7_18_sg11487', []],
  [0x440c291e, 'convenience', 'Quick Picks Mini Mart', 'convenience_dn_25_sg10870', []],
  [0x4b7f9792, 'convenience', "RON Stop'N'Snack - Balsero", 'convenience_id_25_sg10971', []],
  [0xa8f78a48, 'convenience', "RON Stop'N'Snack - Balsero", 'convenience_id_23e_sg10970', []],
  [0x59e19801, 'convenience', "RON Stop'N'Snack - Bayside", 'convenience_nm_06b_sg10717', []],
  [0xc7abe44a, 'convenience', "RON Stop'N'Snack - Little Cuba", 'convenience_ss_16_sg11293', []],
  [0xdeaf37ba, 'convenience', "RON Stop'N'Snack - Salton", 'convenience_ss_03_sg10722', []],
  [0x79eca914, 'convenience', "RON Stop'N'Snack - Southside", 'convenience_ss_56_sg10723', []],
  [0xd9e40fe7, 'convenience', "RON Stop'N'Snack - Washington Beach", 'convenience_nb_25_sg11082', []],
  [0x590f5f17, 'convenience', "Ramon's Groceries", 'convenience_tw2_06_sg11397', []],
  [0xaa369fcc, 'convenience', "Randy's Big Gas Mart", 'convenience_tw7_19_sg11489', []],
  [0xb4138891, 'convenience', "Redshaw's General Store", null, []],
  [0x2e364eaa, 'convenience', "Rico's Convenience Store", 'convenience_sn_37_sg11274', []],
  [0x863e76c7, 'convenience', 'Righto Cash & Carry', null, []],
  [0xef5c3bd1, 'convenience', "Trotman's Supermarket", 'convenience_nb_nrb_01_sg70898', []],
  [0x73d254b9, 'convenience', "Tucker's Citrus Farms", 'convenience_lo_orc_01_sg13770', []],
  [0xaa24df40, 'convenience', 'Vetiver Minimarket', 'convenience_sn_17_sg11250', []],
  [0x76e8aa7a, 'convenience', 'Wells Rosa', 'convenience_ds_27_sg10928', []],
  [0x65689e79, 'convenience', 'XYZ Market', 'convenience_nm_24_sg11137', []],
  [0x59e0db98, 'convenience', 'Xero Food Mart - Ambrosia', 'convenience_tw3_14_sg11435', []],
  [0xf3c726b7, 'convenience', 'Xero Food Mart - Belville', 'convenience_lo_spl_07_sg81512', []],
  [0x7563e914, 'convenience', 'Xero Food Mart - Buckskin Swamp', null, []],
  [0xcf3fa435, 'convenience', 'Xero Food Mart - Buckskin Swamp', null, []],
  [0x1bbcb6f3, 'convenience', 'Xero Food Mart - Capri', 'convenience_tw4_31_sg11460', []],
  [0xba991f38, 'convenience', 'Xero Food Mart - Crosstown', 'convenience_nm_19_sg10718', []],
  [0x1d4eb308, 'convenience', 'Xero Food Mart - Grassrivers', 'convenience_ma_mar_05_sg11031', []],
  [0xb36c8845, 'convenience', 'Xero Food Mart - Grassrivers', 'convenience_ma_mar_04_sg10716', []],
  [0x16942e4a, 'convenience', 'Xero Food Mart - La Perle', 'convenience_sn_02_sg10720', []],
  [0xd1c33c01, 'convenience', 'Xero Food Mart - Millport', 'convenience_nb_nrb_01_sg80004', []],
  [0x242b298c, 'convenience', 'Xero Food Mart - Rockridge', 'convenience_sn_28_sg10721', []],
  [0x83fed7a1, 'convenience', 'Xero Food Mart - Salton', 'convenience_ss_18_sg11294', []],
  [0x8c147a96, 'convenience', 'Xero Food Mart - South Kelly County', 'convenience_ma_cfm_02_sg10714', []],
  [0xd6034104, 'convenience', 'Xero Food Mart - Southside', null, []],
  [0x5dbc7382, 'convenience', 'Xero Food Mart - Southwind', 'convenience_tr_abi_02_sg94026', []],
  [0xec919f83, 'convenience', 'Xero Food Mart - Tequesta', 'convenience_ds_01_sg10888', []],
  [0xdfb782a4, 'convenience', 'Xero Food Mart - Waning Sands', null, []],
  [0x16703b0b, 'convenience', '¡Superprecios! Market', 'convenience_sb_33_sg11200', []],
  [0xed282625, 'convenience', 'Sugar Shack', null, ['inferred']],
  [0xe84c867e, 'liquor', 'Ambrosia Liquors', 'liquor_tw3_06_sg10730', []],
  [0xc36b9e22, 'liquor', 'Corked Wine Bank', 'liquor_sb_49_sg11220', []],
  [0xada38d42, 'liquor', 'Discount Liquors', 'liquor_ss_68_sg11347', []],
  [0xcbcf59dd, 'liquor', 'Dutch Courage', null, []],
  [0x66766cdb, 'liquor', 'Liquor Store', null, []],
  [0x7927fc97, 'liquor', 'Ocean Beach Liquor', null, []],
  [0x7ce0aade, 'liquor', 'One Stop Liquor - Key Lento', 'liquor_ky_23_sg10994', []],
  [0x03040242, 'liquor', 'One Stop Liquor - Ocean Beach', 'liquor_sb_47_sg11217', []],
  [0x74b5f13b, 'liquor', 'Palmis Liquor', null, []],
  [0xa6bc8c2f, 'liquor', 'Three Sheets Liquor', null, []],
  [0xd51cefaa, 'liquor', "Uncle Jack's Liquor - Bayside", null, []],
  [0x6f11c9d9, 'liquor', "Uncle Jack's Liquor - Port Gellhorn", 'liquor_tw10_05e_sg10601', []],
  [0x75489175, 'liquor', "Uncle Jack's Liquor - Tequesta", 'liquor_ds_05_sg10896', []],
  [0xd8d1e843, 'liquor', "Zak's Liquor", 'liquor_sn_05_sg11236', []],
  [0xe94367ce, 'fastfood', "Frank's Waffles", 'fastfood_ds_11_sg11640', []],
  [0xbc291d78, 'fastfood', 'Marbles - Key Lento', 'fastfood_ky_28_sg8563', []],
  [0xfea7bb55, 'fastfood', 'Burger Shot - Ocean Beach', 'fastfood_sb_27_sg10617', []],
  [0xebde8fce, 'fastfood', "Chacey's - Ocean Beach", 'fastfood_sb_27_sg5508', []],
  [0xb11f8471, 'fastfood', 'Pollo Diablo - Ocean Beach', 'fastfood_sb_27_sg5511', []],
  [0xd6237945, 'fastfood', 'Taco Bomb - West Kalaga', 'fastfooddrivethru_fh_shl_05_sg84234', []],
  [0x4cb2501f, 'fastfood', 'Taco Bomb - Gellhorn', 'fastfooddrivethru_lo_int1_02_sg13191', []],
  [0x1a6ee210, 'fastfood', 'Marbles - West Vice-Dale County', 'fastfooddrivethru_ma_cnw_02_sg11912', []],
  [0x973c2c49, 'fastfood', 'Pollo Diablo - Waning Sands', 'fastfooddrivethru_nb_lel01_sg81522', []],
  [0xb6f080e3, 'fastfood', 'Taco Bomb - Waning Sands', 'fastfooddrivethru_nb_lel_01_sg94031', []],
  [0x09a89abc, 'fastfood', 'Pollo Diablo - Millport', 'fastfooddrivethru_nb_tpk_05_sg64454', []],
  [0x677722e1, 'fastfood', 'Peewees - Rockridge', 'fastfooddrivethru_sn_47_sg10621', []],
  [0xd4764cc9, 'fastfood', "Chacey's - Salton", 'fastfooddrivethru_ss_01_sg24008', []],
  [0xc6160d96, 'fastfood', 'Pollo Diablo - VCIA', 'fastfooddrivethru_ss_30_sg12395', []],
  [0x40133175, 'fastfood', 'Marbles - Salton', 'fastfooddrivethru_ss_43_sg11951', []],
  [0x3ab1ff72, 'fastfood', 'Peewees - Southside', 'fastfooddrivethru_ss_72_sg24053', []],
  [0x6376511e, 'fastfood', "Chacey's - Southside", 'fastfooddrivethru_ss_72_sg24054', []],
  [0x69f05d99, 'fastfood', 'Pollo Diablo - Hamlet', 'fastfooddrivethru_tw2_08_sg11398', []],
  [0x3f25a897, 'fastfood', 'Marbles - Ambrosia', 'fastfooddrivethru_tw3_06_sg11429', []],
  [0x91475d35, 'fastfood', 'Peewees - Belville', 'fastfooddrivethru_tw5_05_sg24168', []],
  [0xb2d46cfc, 'fastfood', 'Taco Bomb - Belville', 'fastfooddrivethru_tw5_11_sg81020', []],
  [0xb489bb73, 'ammunation', 'Vice City Gun & Pawn', 'ammunation_sn_45_sg11284', []],
  [0x685c3489, 'ammunation', 'Pawn & Gun - Port Gellhorn', 'ammunation_tw10_04b_sg8692', []],
  [0x9da91dea, 'deli', 'Asian Fusion', 'deli_tw10_03_sg10597', []],
  [0x155acc78, 'deli', 'La Madre Cafeteria', 'deli_sn_44_sg71492', []],
  [0x4694facc, 'kiosk', 'Brodies Snack Bar - Waning Sands', 'kiosk_nb_lel_02_sg97716', []],
];
export const BY_ID = new Map(LOCATIONS.map((x) => [x[0], x]));
export const WRITABLE_IDS = new Map(LOCATIONS.filter((x) => x[1] in TYPES).map((x) => [x[0], x]));
export const BANK_IDS = LOCATIONS.filter((x) => BANK_TYPES.includes(x[1])).map((x) => x[0]);
export const LARGE_BANKS = LOCATIONS.filter((x) => BANK_TYPES.includes(x[1]) && x[4].includes('large')).map((x) => x[0]);
// Banks whose vault the game itself marked (the 100% save's five vault jobs). Three of the eight are still unknown.
export const VAULT_BANKS = [0xf11a988d, 0x22c7ce5a, 0xb23735cd, 0x4e0ef11d, 0xe9f95df9];
export const LIKELY_VAULTS = BANK_IDS.filter((h) => VAULT_BANKS.includes(h) || LARGE_BANKS.includes(h));   // the default: 13 banks
export const VAULT_SETS = { likely: LIKELY_VAULTS, large: LIKELY_VAULTS, known: VAULT_BANKS };       // 'large': the old name

// Python's str.capitalize()
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
const hx = (v) => '0x' + (v >>> 0).toString(16);

// ---------------------------------------------------------------- FlagState (Discovery section)
export function _hex_data(t, s) {
  for (const [k, a, z] of fl.members(t, s)) if (k === '$data') return parseInt(t.slice(a + 1, z - 1), 16) >>> 0;
  throw new fl.FeatureError('layout_changed');
}

// [array_start, array_end, Map name hash -> [flags_start, flags_end, value]] of Discovery FlagState
export function _flagstate(t) {
  const [s, e] = fl.walk(t, fl.CODE, fl.key(SEC_DISC), K_FLAGSTATE);
  if (t[s] !== '[') throw new fl.FeatureError('layout_changed');
  const out = new Map();
  for (const [a] of fl.elements(t, s)) {
    const mem = new Map(fl.members(t, a).map(([k, x, y]) => [k, [x, y]]));
    if (!mem.has(K_NAME) || !mem.has(K_FLAGS) || t[mem.get(K_NAME)[0]] !== '{') throw new fl.FeatureError('layout_changed');
    const name = _hex_data(t, mem.get(K_NAME)[0]);
    const [fs, fe] = mem.get(K_FLAGS);
    const tok = t.slice(fs, fe);
    if (!/^[0-9]+$/.test(tok) || out.has(name)) throw new fl.FeatureError('layout_changed');
    out.set(name, [fs, fe, Number(tok)]);
  }
  return [s, e, out];
}

export const _entry = (h, flags) => `{"${K_NAME}":{"$data":"0x${fl.hexid(h)}"},"${K_FLAGS}":${flags}}`;

// true when Dutch Courage is fully hit but its count sits on the convenience stores' counter, as 1.45.0 and earlier
// wrote it: the liquor counter is exactly one below its fully hit locations and the convenience counter is not 0
export function _dc_miscounted(st, fs) {
  const f = fs.get(DUTCH_COURAGE);
  if (!f || !(f[2] & FULL)) return false;
  const liq = st.value(FULLYHIT, TYPES.liquor[0]), conv = st.value(FULLYHIT, TYPES.convenience[0]);
  const full = LOCATIONS.filter((x) => x[1] === 'liquor' && fs.has(x[0]) && fs.get(x[0])[2] & FULL).length;
  return liq !== null && conv !== null && conv >= 1 && liq === full - 1;
}

// ---------------------------------------------------------------- read
export function _line_state(st, key) {
  const [label, total, [base, qual], pq, , where] = LINES[key];
  const value = st.value(base, qual);
  const pct = pq ? st.value(TP, pq) : null;
  return { key, label, value, of: total, shown: value === null ? null : Math.min(value, total),
    percent: pct, percentRow: pq ? `${TP}.${pq}` : null,
    percentConsistent: pq === null || pct === null || value === null ? null : Math.abs(pct - fl.pct32(value, total)) <= 2e-6,
    done: value !== null && value >= total, where };
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// [min, max] the line counter may be, from its per-type counters; null when a counter is missing
export function _types_range(st, key) {
  if (key in LINE_SUMS) {
    const [base, quals] = LINE_SUMS[key];
    const vals = quals.map((q) => st.value(base, q));
    if (vals.includes(null)) return null;
    return [sum(vals), sum(vals)];
  }
  if (key === 'stickups') {
    const sure = STICKUP_SURE.map((q) => st.value(FULLYHIT, q));
    const maybe = STICKUP_MAYBE.map((q) => st.value(FULLYHIT, q));
    if (sure.includes(null) || maybe.includes(null)) return null;
    return [sum(sure), sum(sure) + sum(maybe)];
  }
  return null;                                              // the Robberies page lines are per-type counters themselves
}

// add typesMin/typesMax/typesConsistent, locationsConsistent and itemsAgree to a line state
export function _line_checks(line, key, st, rows) {
  const rng = _types_range(st, key);
  const v = line.value;
  [line.typesMin, line.typesMax] = rng === null ? [null, null] : rng;
  line.typesConsistent = rng === null || v === null ? null : rng[0] <= v && v <= rng[1];
  const checks = key === 'vaults' ? BANK_TYPES.map((t) => rows[t].vaultConsistent)
    : (key === 'stickups' ? STICKUP_TYPES : LINES[key][4]).map((t) => rows[t].consistent);
  line.locationsConsistent = checks.length ? checks.every(Boolean) : null;
  const known = [line.typesConsistent, line.locationsConsistent].filter((x) => x !== null);
  line.itemsAgree = known.length ? known.every(Boolean) : null;
  return line;
}

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const [, , fs] = _flagstate(s.text(SEC_DISC));
  const locs = [];
  for (const [h, typ, label, name, flags] of LOCATIONS) {
    const f = fs.get(h);
    const v = f ? f[2] : 0;
    locs.push({ id: fl.hexid(h), label, type: typ, name, inferred: flags.includes('inferred'),
      size: flags.includes('large') ? 'large' : flags.includes('small') ? 'small' : null,
      flags: f === undefined ? null : hx(f[2]), hit: Boolean(v & HIT), fullyHit: Boolean(v & FULL),
      registers: Boolean(v & TILLS), safe: Boolean(v & SAFE), vault: Boolean(v & VAULT),
      robberies: st.value('robbed', h), writable: typ in TYPES });
  }
  const fullOf = Object.fromEntries(Object.keys(ALL_TYPES).map((t) => [t, locs.filter((x) => x.type === t && x.fullyHit).length]));
  const types = [], rows = {};
  for (const [typ, [q, lineQ, label]] of Object.entries(ALL_TYPES)) {
    if (typ === 'kiosk') continue;                          // counted on the convenience stores' row
    const mine = locs.filter((x) => x.type === typ);
    const full = fullOf[typ];
    const counter = st.value(FULLYHIT, q);
    const row = { type: typ, label, locations: mine.length, fullyHit: full, counter,
      consistent: counter === full, lineCounter: lineQ, writable: typ in TYPES };
    if (typ === 'convenience') {                            // the game counts a fully hit kiosk here too
      const kiosks = fullOf.kiosk;
      Object.assign(row, { kiosks: locs.filter((x) => x.type === 'kiosk').length, kiosksFullyHit: kiosks,
        consistent: counter === full + kiosks });
    }
    if (typ in MONTAGE) {                                   // counted by the story without a FlagState entry
      const [h, mlabel] = MONTAGE[typ];
      Object.assign(row, { montage: mlabel, montageRobberies: st.value('robbed', h),
        consistent: counter !== null && (counter - full === 0 || counter - full === 1) });
    }
    if (typ === 'liquor') row.dutchCourageOnConvenience = _dc_miscounted(st, fs);
    if (BANK_TYPES.includes(typ)) {
      const vb = mine.filter((x) => x.vault).length;
      const vc = st.value('robbedvaultsunique', q);
      Object.assign(row, { vaultsHit: vb, vaultCounter: vc, vaultConsistent: vc === vb });
    }
    if (JOB_TYPES.includes(typ)) {                          // registers and safe: taken with every full hit of these
      const th = mine.filter((x) => x.registers).length, sh = mine.filter((x) => x.safe).length;
      const tc = st.value('robbedtillsunique', q), sc = st.value('robbedsafesunique', q);
      const bare = mine.filter((x) => x.fullyHit && !(x.registers && x.safe)).length;
      Object.assign(row, { registersTaken: th, registersCounter: tc, safesTaken: sh, safesCounter: sc,
        registersConsistent: tc === th && sc === sh, fullWithoutRegisters: bare });
    }
    types.push(row);
    rows[typ] = row;
  }
  const hitBits = [...fs.values()].filter(([, , v]) => v & HIT).length;
  const allCounter = st.value(FULLYHIT, 0);
  const lines = LINE_ORDER.map((k) => _line_checks(_line_state(st, k), k, st, rows));
  const agree = lines.map((x) => x.itemsAgree).filter((x) => x !== null);
  return {
    feature: FEATURE, lines, types,
    locationsHit: { counter: allCounter, flagged: hitBits, offset: allCounter === null ? null : allCounter - hitBits },
    locations: locs, largeBanks: LARGE_BANKS.map(fl.hexid),
    vaultBanks: VAULT_BANKS.map(fl.hexid), likelyVaults: LIKELY_VAULTS.map(fl.hexid),
    itemsAgree: agree.length ? agree.every(Boolean) : null,
    flagStateEntries: fs.size, overall: st.value(...checklist.OVERALL),
    possible: lines.filter((x) => !x.done).map((x) => x.key),
    risk: 'medium',
    notes: ['Marks robbery locations fully hit the way the game records it (Discovery FlagState bits 0x80000 and 0x80) '
      + 'and moves the per-type and checklist counters, the 100% rows and the overall figure by the same amount.',
    'No cash, loot, robbery count or CASH STOLEN is added; wanted level, heat and cooldowns are not touched.',
    'Only 8 banks have a vault and the save does not say which. Five are known from game-written saves, one of '
      + 'them a small bank (Fleeca - Tequesta); by default those five and the other large banks get their vault '
      + 'marked, 13 in all (VAULTS HIT then reads 13 and should show 8 / 8). A vault alone is written as the game '
      + 'writes a vault job: hit and vault, not fully hit.',
    'Each line is checked against the sum of its per-type counters (itemsAgree); a line set on its own, '
      + 'without the locations behind it, reads false.',
    "Kiosks, delis and gun shops are read only: a kiosk counts on the convenience stores' counter, but it is "
      + 'not one of the 72 stores.',
    'Liquor stores: 14 with Dutch Courage (listed as a convenience store up to 1.45.0; completing the liquor '
      + 'stores moves its count from the convenience stores if 1.45.0 or earlier marked it). Fast food joints are '
      + "read only: the value the game writes for a fully hit one isn't known yet.",
    "STICK UPS (convenience + liquor + fast food) and SMASH 'N' GRABS end above their totals (86 / 50, "
      + '35 / 34); the percentages cap at 100.'],
  };
}

// ---------------------------------------------------------------- apply
const iterable = (x) => x !== null && x !== undefined && typeof x !== 'string' && !Buffer.isBuffer(x) && typeof x[Symbol.iterator] === 'function';
const has = (allowed, h) => (allowed instanceof Map || allowed instanceof Set ? allowed.has(h) : allowed.includes(h));

export function _ids(x, allowed, code) {
  if (!iterable(x)) throw new fl.FeatureError('bad_request');
  const out = [];
  for (const v of x) {
    let h;
    if (typeof v === 'number') h = fl.h(v);
    else {
      const sv = String(v);
      h = fl.h(sv.toLowerCase().startsWith('0x') ? '0x' + sv.slice(2) : '0x' + sv);
    }
    if (!has(allowed, h)) throw new fl.FeatureError(code === 'unknown_location' && BY_ID.has(h) ? 'not_offered' : code);
    out.push(h);
  }
  return [...new Set(out)];
}

// banks to mark vault hit for a choice.vaults value: a VAULT_SETS name or a list of bank ids
export function _vaults(v) {
  if (typeof v === 'string') {
    if (!Object.hasOwn(VAULT_SETS, v)) throw new fl.FeatureError('bad_request');
    return [...VAULT_SETS[v]];
  }
  return _ids(v, BANK_IDS, 'unknown_bank');
}

// [locations to mark fully hit, banks to mark vault hit] for a choice; see apply()
export function targets(choice) {
  choice = choice || {};
  if ('locations' in choice) {
    const full = _ids(choice.locations, WRITABLE_IDS, 'unknown_location');
    const v = 'vaults' in choice ? choice.vaults : 'none';
    const vault = v === null || v === 'none' ? [] : _vaults(v);
    return [full, vault];
  }
  const vaults = 'vaults' in choice ? choice.vaults : 'likely';
  let lines = 'lines' in choice ? choice.lines : 'all';
  if (lines === 'all') lines = [...LINE_ORDER];
  else if (!iterable(lines) || [...lines].some((k) => !LINE_ORDER.includes(k))) throw new fl.FeatureError('unknown_line');
  lines = [...lines];
  const stick = 'stickups' in choice ? choice.stickups : 'convenience';
  if (stick !== 'convenience' && stick !== 'convenience_liquor') throw new fl.FeatureError('bad_request');
  const types = new Set();
  for (const k of lines) for (const t of LINES[k][4]) types.add(t);
  if (lines.includes('stickups') && stick === 'convenience_liquor') types.add('liquor');
  const full = LOCATIONS.filter((x) => types.has(x[1])).map((x) => x[0]);
  let vault = [];
  if (lines.includes('vaults')) {
    if (vaults === null || vaults === 'none') throw new fl.FeatureError('bad_request');   // VAULTS HIT asked for with no vaults
    vault = _vaults(vaults);
  }
  return [full, vault];
}

// choice (all optional): lines: 'all' (default) or a list of LINE_ORDER keys; stickups: 'convenience' (default) or
// 'convenience_liquor'; vaults: 'likely' (default, 13 banks), 'known' (the five), 'large' (= 'likely'), 'none', or a
// list of bank ids; locations: a list of location ids to mark fully hit instead of whole lines (vaults only if given).
// -> [new Buffer, log]; the same Buffer when everything chosen is already marked.
export function apply(b, choice = null) {
  const [full, vault] = targets(choice);
  const s = new fl.Save(b);
  let t = s.text(SEC_DISC);
  const [, arrE, fs] = _flagstate(t);
  const want = new Map();
  for (const h of full) want.set(h, (want.get(h) || 0) | (JOB_TYPES.includes(BY_ID.get(h)[1]) ? JOB_FLAGS : NEW_FLAGS));
  for (const h of vault) want.set(h, (want.get(h) || 0) | HIT | VAULT);
  const st = new fl.Stats(s.text(fl.STATS));
  let newHit = 0;
  const newFull = new Map(), newVault = new Map(), newTills = new Map(), newSafes = new Map();
  const edits = [], appends = [], log = [];
  const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const [h, typ, label] of LOCATIONS) {                // table order keeps the output deterministic
    if (!want.has(h)) continue;
    const old = fs.has(h) ? fs.get(h)[2] : null;
    const cur = old || 0;
    const nv = (cur | want.get(h)) >>> 0;
    if (nv === cur && old !== null) continue;
    if (!(cur & HIT)) newHit += 1;
    if (nv & FULL && !(cur & FULL)) inc(newFull, typ);
    if (nv & VAULT && !(cur & VAULT)) inc(newVault, typ);
    if (nv & TILLS && !(cur & TILLS)) inc(newTills, typ);
    if (nv & SAFE && !(cur & SAFE)) inc(newSafes, typ);
    if (old === null) appends.push(_entry(h, nv));
    else edits.push([fs.get(h)[0], fs.get(h)[1], String(nv)]);
    log.push({ what: 'location', id: fl.hexid(h), label, type: typ, from: old === null ? null : hx(old), to: hx(nv) });
  }
  const dcFix = want.has(DUTCH_COURAGE) && _dc_miscounted(st, fs);       // read before any counter moves
  if (!log.length && !dcFix) return [b, []];

  const bump = (base, qual, n, label) => {
    const cur = st.value(base, qual);
    if (cur === null) throw new fl.FeatureError('layout_changed');
    st.set(base, qual, cur + n, label);
    return cur + n;
  };

  if (newHit) bump(FULLYHIT, 0, newHit, 'Robbery locations hit');
  const lineN = new Map();
  for (const [typ, n] of newFull) {
    const [q, lineQ, label] = TYPES[typ];
    bump(FULLYHIT, q, n, `${label}: locations fully hit`);
    lineN.set(lineQ, (lineN.get(lineQ) || 0) + n);
  }
  for (const [lineQ, n] of lineN) bump(FULLYHIT, lineQ, n, `Locations fully hit: ${lineQ}`);
  if (dcFix) {                                              // both count on STICK UPS, so that line stays as it is
    bump(FULLYHIT, TYPES.convenience[0], -1, 'Convenience stores: locations fully hit (Dutch Courage moved out)');
    bump(FULLYHIT, TYPES.liquor[0], 1, 'Liquor stores: locations fully hit (Dutch Courage moved in)');
    log.push({ what: 'counter', id: fl.hexid(DUTCH_COURAGE), label: 'Dutch Courage', type: 'liquor',
      from: 'counted as a convenience store', to: 'counted as a liquor store' });
  }
  if (newVault.size) {
    for (const [typ, n] of newVault) {
      const q = TYPES[typ][0];
      bump('robbedvaultsunique', q, n, `${TYPES[typ][2]}: vaults hit`);
      bump('robbedvaults', q, n, `${TYPES[typ][2]}: vaults robbed`);
    }
    const total = sum([...newVault.values()]);
    bump('robbedvaultsunique', 0, total, 'Vaults hit');
    bump('robbedvaults', 0, total, 'Vaults robbed');
  }
  for (const [added, uniq, plain, what] of [[newTills, 'robbedtillsunique', 'robbedtills', 'registers'],
    [newSafes, 'robbedsafesunique', 'robbedsafes', 'safes']]) {
    if (!added.size) continue;
    let raised = 0;
    for (const [typ, n] of added) {
      const q = TYPES[typ][0], label = TYPES[typ][2];
      const u = bump(uniq, q, n, `${label}: ${what} taken`);
      const p = st.value(plain, q);
      if (p === null) throw new fl.FeatureError('layout_changed');
      if (p < u) {                                          // repeats included, so never below the unique count
        st.set(plain, q, u, `${label}: ${what} robbed`);
        raised += u - p;
      }
    }
    bump(uniq, 0, sum([...added.values()]), `Locations with ${what} taken`);
    if (raised) bump(plain, 0, raised, `${capitalize(what)} robbed`);
  }
  for (const key of LINE_ORDER) {                           // cached 100% rows of the checklist lines
    const [label, of, [base, qual], pq] = LINES[key];
    if (pq === null) continue;
    const cnt = st.value(base, qual);
    if (st.row(TP, pq) === null || cnt === null) throw new fl.FeatureError('layout_changed');
    st.set(TP, pq, fl.pct32(cnt, of), `${capitalize(label)}, part of 100% completion`);
  }
  checklist.refresh_overall(st);

  // Discovery text: flag tokens in place, new entries appended; applied from the end backwards
  if (appends.length) {
    const close = arrE - 1;                                 // index of ']'
    const joined = appends.join(',');
    edits.push([close, close, fs.size ? ',' + joined : joined]);
  }
  edits.sort((x, y) => y[0] - x[0]);
  let last = t.length + 1;
  for (const [a, z, nw] of edits) {
    if (z > last) throw new fl.FeatureError('layout_changed');
    t = t.slice(0, a) + nw + t.slice(z);
    last = a;
  }
  JSON.parse(t);
  s.set_text(SEC_DISC, t);
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(slog)];
}
