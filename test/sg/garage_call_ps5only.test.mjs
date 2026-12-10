// Port of NotHGM/save-garage tests/test_garage_call_ps5only.py (GPL-3.0, with the additional terms in NOTICE): a
// ScooterBrothers call on a save that isn't a PS5 one (1.55.0, domfix-155; reworded 1.56.0, armedxbox-195). Save Garage
// writes an Xbox save's vehicles exactly as a PS5 one's, so its page shows a note on an Xbox (or PC build) save: under a
// call being added, under an aircraft standout's call, and on an aircraft standout's card; the option itself stays.
// Left out: all of it (Text.test_note_in_page, Text.test_translated, Page.test_ps5_only_note). Every check reads or runs
// save-garage's own page and translations (ui/app.js through a node subprocess, ui/i18n/*.json); there is no engine
// check in it. Savit's page and texts are its own. The engine side of calls is in garage_aircraft_call.test.mjs.
