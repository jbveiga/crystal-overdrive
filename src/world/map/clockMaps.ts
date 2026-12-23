/**
 * @fileoverview Maps whose colors follow the clock: PALETTE_AUTO in the original data/maps/maps.asm.
 * @module world/map/clockMaps
 * @exports followsClock
 * @layer world
 *
 * Names are the original map names, lowercased; our ids match them once underscores are removed.
 * tests/world/timeOfDayColors.test.ts checks the list against scripts/pokecrystal_raw.
 */

/** Every one of these is a TOWN or ROUTE, so they all use the original's outdoor color table. */
const CLOCK_MAPS: ReadonlySet<string> = new Set(
  (
    'olivinecity route38 route39 olivineport battletoweroutside route40 route41 cianwoodcity mahoganytown ' +
    'route42 route44 nationalpark ecruteakcity tintowerroof route37 route45 route46 blackthorncity ' +
    'cinnabarisland route19 route20 route21 ceruleancity route4 route9 route10north route24 route25 ' +
    'azaleatown route33 lakeofrage route43 violetcity route32 route35 route36 ruinsofalphoutside ' +
    'goldenrodcity route34 vermilioncity route6 route11 vermilionport pallettown route1 pewtercity route3 ' +
    'mountmoonsquare route23 silvercaveoutside route13 route14 route15 route18 fuchsiacity route8 route12 ' +
    'route10south lavendertown route28 celadoncity route7 route16 route17 viridiancity route2 route22 ' +
    'route26 route27 route29 newbarktown route5 saffroncity route30 route31 cherrygrovecity'
  ).split(' ')
);

export function followsClock(mapId: string): boolean {
  return CLOCK_MAPS.has(mapId.replace(/_/g, ''));
}
