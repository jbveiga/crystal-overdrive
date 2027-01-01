# Visit 2026-12-27: start menu and its screens (review)
Reviewed: live run in headless Chrome, 1280x800 and 390x844, real keys and clicks, save with 6 Pokémon. Detector on src/ui and index.html.
Findings: back flow inconsistent (Party, Bag, Missions go to the overworld; Pokédex, Trainer Card, Save, Settings go to the start menu); X and Backspace close nothing but Missions and Pokégear; Pokégear has no back button; many controls under 44 px on a phone; Pokédex tabs clipped at 390 px.
Ask first: sci-fi voice ("TACTICAL PARTY OS", "DEPLOYABLE SQUAD", "SPECIMEN ROSTER"); purple-pink gradients on title, speed button, HUD.
Not checked: battle menus, PC, shop, Pokégear tabs, summary screens, dark/zoom, screen reader, performance (not profiled).

## Second pass 2026-12-28: battle menus, PC, shop, Pokégear, party; 1280x800 and 390x844; CSS zoom 200%; light colour scheme
Findings: party cards and PC slots are not keyboard reachable; Tab leaves open screens; contrast fails (PC 23, battle 5, Bag 5, party 3 elements); PC header and battle move cards clipped on phones; BUG/LOG/speed buttons overlap on phones; Pokégear close button off screen at 200% zoom; more sci-fi copy (PC "STORAGE MATRIX", radar "BIO-SIGNALS").
Fine: battle back buttons (Escape and X both work), shop buy/sell tabs, no page errors, no unnamed buttons, no horizontal page scroll.
Not checked: party summary and move screens (could not open them by script), Pokégear phone/clock (not in this screen), a real screen reader, performance (not profiled), light mode (game ignores the colour scheme).

## Title screen review 2026-12-28 (1280x800, 390x844, with and without a save)
Findings: menu entries are divs (no Tab, no role); reduced motion ignored (12 animations); Options controls under 44 px on phone; keyboard footer shown on phones; engineering tagline; gradient logo and glow; emoji before each Options row.
Fine: New Game with a save warns first; Continue is the first entry; modals have dialog roles and close with X; no page errors; no horizontal scroll.
Not checked: Escape and Backspace separately on the title modals (X closed them first in my run); import/export flow; a real screen reader; performance (not profiled).
