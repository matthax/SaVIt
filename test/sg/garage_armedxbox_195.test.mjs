// Port of NotHGM/save-garage tests/test_garage_armedxbox_195.py (GPL-3.0, with the additional terms in NOTICE): GitHub
// #195 (Xbox, 1.56.0), the first player confirmation that the Armed vehicle weapons (Armed Valkyrie, Armed Buzzard) and
// a called P-996 LAZER's weapons work on an Xbox, the weapon swap picked on the weapon wheel but only holding while on
// the ground. The Python file pins the reworded in-app notes (ui/app.js GA_ARMED_NOTE and GA_CALL_PS5_ONLY) and their
// translations.
// Left out: all of it (App.test_armed_note, App.test_call_note, App.test_translated). Every check reads save-garage's
// own page and translations (ui/app.js, ui/i18n/*.json); there is no engine check in it. Savit's page and texts are its
// own. The engine side of armed builds and calls is in garage_armed.test.mjs and garage_aircraft_call.test.mjs.
