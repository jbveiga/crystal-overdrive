/**
 * @fileoverview Map environments Escape Rope cares about, from the original data/maps/maps.asm.
 * @module world/map/mapEnvironment
 * @exports isDigEnvironment, isTownOrRoute
 * @layer world
 *
 * Names are the original map names, lowercased; our ids match them once underscores are removed.
 * tests/world/escapeRope.test.ts checks both lists against scripts/pokecrystal_raw.
 */

/** CAVE and DUNGEON maps: the only places Escape Rope works. */
const CAVE_OR_DUNGEON = new Set(
  (
    'sprouttower1f sprouttower2f sprouttower3f tintower1f tintower2f tintower3f tintower4f tintower5f ' +
    'tintower6f tintower7f tintower8f tintower9f burnedtower1f burnedtowerb1f ruinsofalphhoohchamber ' +
    'ruinsofalphkabutochamber ruinsofalphomanytechamber ruinsofalphaerodactylchamber ruinsofalphinnerchamber ' +
    'ruinsofalphhoohitemroom ruinsofalphkabutoitemroom ruinsofalphomanyteitemroom ruinsofalphaerodactylitemroom ' +
    'ruinsofalphhoohwordroom ruinsofalphkabutowordroom ruinsofalphomanytewordroom ruinsofalphaerodactylwordroom ' +
    'unioncave1f unioncaveb1f unioncaveb2f slowpokewellb1f slowpokewellb2f olivinelighthouse1f ' +
    'olivinelighthouse2f olivinelighthouse3f olivinelighthouse4f olivinelighthouse5f olivinelighthouse6f ' +
    'teamrocketbaseb1f teamrocketbaseb2f teamrocketbaseb3f ilexforest goldenrodunderground ' +
    'goldenrodundergroundswitchroomentrances goldenroddeptstoreb1f goldenrodundergroundwarehouse ' +
    'mountmortar1foutside mountmortar1finside mountmortar2finside mountmortarb1f icepath1f icepathb1f ' +
    'icepathb2fmahoganyside icepathb2fblackthornside icepathb3f whirlislandnw whirlislandne whirlislandsw ' +
    'whirlislandcave whirlislandse whirlislandb1f whirlislandb2f whirlislandlugiachamber silvercaveroom1 ' +
    'silvercaveroom2 silvercaveroom3 silvercaveitemrooms darkcavevioletentrance darkcaveblackthornentrance ' +
    'dragonsden1f dragonsdenb1f tohjofalls diglettscave mountmoon rocktunnel1f rocktunnelb1f safarizonebeta ' +
    'victoryroad'
  ).split(' ')
);

/** TOWN and ROUTE maps: entering a building or cave from one saves the way back out. */
const TOWN_OR_ROUTE = new Set(
  (
    'route38 route39 olivinecity route42 route44 mahoganytown nationalpark nationalparkbugcontest ' +
    'ruinsofalphoutside ecruteakcity route45 route46 blackthorncity route19 route20 route21 cinnabarisland ' +
    'route4 route9 route10north route24 route25 ceruleancity route33 azaleatown route43 lakeofrage route32 ' +
    'route35 route36 route37 violetcity route34 goldenrodcity route6 route11 vermilioncity route1 pallettown ' +
    'route3 pewtercity olivineport vermilionport mountmoonsquare tintowerroof route23 route13 route14 route15 ' +
    'route18 fuchsiacity route8 route12 route10south lavendertown route28 silvercaveoutside route7 route16 ' +
    'route17 celadoncity route40 route41 cianwoodcity battletoweroutside route2 route22 viridiancity route26 ' +
    'route27 route29 newbarktown route5 saffroncity route30 route31 cherrygrovecity'
  ).split(' ')
);

export function isDigEnvironment(mapId: string): boolean {
  return CAVE_OR_DUNGEON.has(mapId.replace(/_/g, ''));
}

export function isTownOrRoute(mapId: string): boolean {
  return TOWN_OR_ROUTE.has(mapId.replace(/_/g, ''));
}
