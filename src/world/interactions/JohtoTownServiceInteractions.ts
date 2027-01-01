/**
 * @fileoverview JohtoTownServiceInteractions domain module implementation.
 * @module world/interactions/JohtoTownServiceInteractions
 * @role JohtoTownServiceInteractions Component
 * @exports getJohtoTownServiceInteractions
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-344: Implementation | L345-726: Handlers & Exports
 */

import type { NpcInteractionRegistration } from '../../types/gameContext';
import { BattleAudio } from '../../audio/BattleAudio';
import { martForClerk } from '../../core/martStock';
import { DAY_SIBLINGS } from '../npcData';
import { ModernHMHandler } from '../ModernHMHandler';
import { walkOffThenRemove } from '../CutsceneWalkOff';
import { ItemfinderRadar } from '../ItemfinderRadar';
import type { Direction } from '../../types/game';
import { getVioletAndAzaleaServiceInteractions } from './VioletAndAzaleaServiceInteractions';

// Canon text from scripts/pokecrystal_raw/maps__EcruteakItemfinderHouse.asm
const ITEMFINDER_ADVENTURE_TEXT = [
  "Ah. You're on an adventure with your POKéMON?",
  "Well, what's an adventure without treasure hunting?",
  'Am I right, or am I right?',
] as const;
const ITEMFINDER_TRUE_SPIRIT_TEXT = [
  'Good! You understand the true spirit of adventure.',
  'I like that! Take this with you.',
] as const;
const ITEMFINDER_EXPLANATION_TEXT = [
  "There are many items lying about that aren't obvious.",
  'Use ITEMFINDER to check if there is an item on the ground near you.',
  "It doesn't show the exact spot, so you'll have to look yourself.",
  "Oh yeah--I heard there are items in ECRUTEAK's BURNED TOWER.",
] as const;
const ITEMFINDER_NO_TEXT = ['Oh… To each his own, I suppose…'] as const;

/**
 * Exact exit paths for Jasmine in `maps__OlivineLighthouse6F.asm` after curing Amphy.
 * Keyed by `VAR_FACING` (player facing direction).
 */
export const JASMINE_LIGHTHOUSE_LEAVE_STEPS: Readonly<Record<Direction, readonly Direction[]>> = {
  DOWN: ['DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'UP', 'RIGHT', 'RIGHT', 'RIGHT'],
  RIGHT: ['UP', 'UP', 'RIGHT', 'UP', 'UP', 'UP'],
  UP: ['UP', 'UP', 'RIGHT', 'UP', 'UP'],
  LEFT: ['UP', 'UP', 'RIGHT', 'UP', 'UP'],
};

// Canon text from maps__OlivineGoodRodHouse.asm. Kept here (not imported from `../npcs/`)
// to preserve bundle init order. Verified against asm by `tests/world/fishingRods.test.ts`.
export const GOOD_ROD_GURU_OFFER_TEXT: readonly string[] = [
  'OLIVINE is on the sea!',
  "And if it's on the sea, there are bound to be fish!",
  "I've fished here for 30 years.",
  'Would you like to face the sea and fish?',
];
export const GOOD_ROD_GURU_YES_TEXT: readonly string[] = [
  'Ah, hahah! We have ourselves a new angler!',
];
export const GOOD_ROD_GURU_GAVE_TEXT: readonly string[] = [
  "Fish aren't found in the sea alone.",
  'They go wherever there is water.',
];
export const GOOD_ROD_GURU_NO_TEXT: readonly string[] = [
  "Whaaat? You don't like to fish!? Incomprehensible!",
];
export const GOOD_ROD_GURU_AFTER_TEXT: readonly string[] = [
  'How are things? Land the big one?',
];

/**
 * JohtoTownServiceInteractions — Day Siblings, Dance Theater Surf, Chuck's Wife,
 * Olivine Sailor & Good Rod, Moomoo Farm, Cianwood Pharmacy, Amphy, Lapras,
 * Kyle Trade, Earl's Academy, Charcoal Kiln, and Kurt's House.
 *
 * Strict Layer Purity: Zero DOM and zero PixiJS imports.
 */
export function getJohtoTownServiceInteractions(): NpcInteractionRegistration[] {
  return [
    // 1. Day-of-Week Siblings (Monica, Tuscany, Wesley, Arthur, Frieda, Santos, Sunny)
    {
      actions: ['DAY_SIBLING_EVENT'],
      handler: (targetNpc, _map, ctx) => {
        const sibling =
          DAY_SIBLINGS[targetNpc.id] ||
          Object.values(DAY_SIBLINGS).find(
            (s) =>
              s.name.toLowerCase().includes(targetNpc.id.toLowerCase()) ||
              targetNpc.id.toLowerCase().includes(s.id.toLowerCase())
          );

        if (sibling) {
          const todayDayIndex = ctx.gameClock ? ctx.gameClock.getDayOfWeek() : new Date().getDay();

          if (todayDayIndex !== sibling.dayOfWeekIndex) {
            const wrongPages =
              sibling.wrongDayPages && sibling.wrongDayPages.length > 0
                ? sibling.wrongDayPages
                : [`${sibling.name.toUpperCase()}: Today's not ${sibling.day}. How disappointing.`];
            ctx.openDialogue(wrongPages, targetNpc.speaker);
            return true;
          }

          if (ctx.storyFlags.has(sibling.flag)) {
            ctx.openDialogue(sibling.alreadyGivenPages, targetNpc.speaker);
            return true;
          }

          ctx.storyFlags.add(sibling.flag);
          if (!ctx.inventory.items) ctx.inventory.items = {};
          ctx.inventory.items[sibling.itemId] = (ctx.inventory.items[sibling.itemId] || 0) + 1;
          BattleAudio.playOverworldSound('FANFARE');
          ctx.openDialogue(sibling.giftPages, targetNpc.speaker, () => {
            ctx.saveCurrentGame();
            ctx.showToast(`🎁 Received ${sibling.itemName} from ${sibling.name}!`);
          });
          return true;
        }
        return false;
      },
    },

    // 2. Dance Theater: HM03 Surf Admirer
    {
      npcIds: ['surf_gentleman'],
      handler: (targetNpc, _map, ctx) => {
        const kimonoIds = ['kimono_naoko', 'kimono_sayo', 'kimono_zuki', 'kimono_kuni', 'kimono_miki'];
        const allKimonoDefeated =
          ctx.storyFlags.has('DEFEATED_ALL_KIMONO_GIRLS') ||
          kimonoIds.every((id) => ctx.defeatedTrainers.has(id));

        if (!allKimonoDefeated) {
          const giftPages =
            ctx.playerGender === 'GIRL'
              ? ['Lassie, if you can\ndefeat all the', "KIMONO GIRLS, I'll\ngive you a gift."]
              : ['Lad! If you can\ndefeat all the', "KIMONO GIRLS, I'll\ngive you a gift."];
          ctx.openDialogue(
            [
              'Not only are the\nKIMONO GIRLS great',
              "dancers, they're\nalso skilled at\nPOKéMON.",
              "I always challenge\nthem, but I've",
              'never even left a\nscratch…',
              ...giftPages,
            ],
            targetNpc.speaker
          );
          return true;
        }

        ctx.storyFlags.add('DEFEATED_ALL_KIMONO_GIRLS');
        if (!ctx.storyFlags.has('has_hm03_surf')) {
          ctx.storyFlags.add('has_hm03_surf');
          ctx.storyFlags.add('EVENT_GOT_HM03_SURF');
          if (!ctx.inventory.tms.includes('HM03')) ctx.inventory.tms.push('HM03');
          ctx.missionManager.checkStoryFlags(ctx.storyFlags);
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              'The way you bat-\ntled, it was like\nwatching a dance.',
              'It was a rare\ntreat to see!',
              "I want you to have\nthis. Don't worry\n--take it!",
              "That's SURF.",
              "It's a move that\nlets POKéMON swim\nacross water.",
            ],
            targetNpc.speaker,
            () => {
              const surfCheck = ModernHMHandler.checkSurf(ctx.inventory, ctx.storyFlags, ctx.playerParty);
              if (surfCheck.canUse) {
                ctx.setSurfEnabled?.(true);
              }
              ctx.saveCurrentGame();
              ctx.showToast('🌊 Received HM03 SURF from the Dance Theater Admirer!');
            }
          );
          return true;
        }

        ctx.openDialogue(
          ['I wish my POKéMON\nwere as elegant as\nthe KIMONO GIRLS…'],
          targetNpc.speaker
        );
        return true;
      },
    },

    // 3. Chuck's Wife: HM02 Fly
    {
      npcIds: ['chucks_wife'],
      handler: (targetNpc, _map, ctx) => {
        if (ctx.storyFlags.has('chuck_defeated') || ctx.inventory.badges.includes('storm')) {
          if (!ctx.storyFlags.has('has_hm02_fly')) {
            ctx.storyFlags.add('has_hm02_fly');
            ctx.storyFlags.add('EVENT_GOT_HM02_FLY');
            if (!ctx.inventory.tms.includes('HM02')) ctx.inventory.tms.push('HM02');
            ctx.audioManager.playSfx?.('sfx_badge_get');
            BattleAudio.playOverworldSound('KEY_ITEM');
            ctx.openDialogue([
              'CHUCK’S WIFE: You defeated my husband Chuck? Amazing!',
              'Take this HM02 FLY! It lets your Flying POKéMON carrying you to any town you’ve previously visited!',
            ], targetNpc.speaker, () => {
              ctx.saveCurrentGame();
              ctx.showToast('🦅 Received HM02 FLY from Chuck’s Wife!');
            });
            return true;
          }
          ctx.openDialogue(['CHUCK’S WIFE: Use FLY to soar through the skies across Johto anytime!'], targetNpc.speaker);
          return true;
        }
        ctx.openDialogue(['CHUCK’S WIFE: My husband Chuck is training inside the Gym! Defeat him to earn his respect!'], targetNpc.speaker);
        return true;
      },
    },

    // 4. Olivine Café Sailor: HM04 Strength
    {
      npcIds: ['cafe_sailor'],
      handler: (targetNpc, _map, ctx) => {
        if (!ctx.storyFlags.has('has_hm04_strength')) {
          ctx.storyFlags.add('has_hm04_strength');
          ctx.storyFlags.add('EVENT_GOT_HM04_STRENGTH');
          if (!ctx.inventory.tms.includes('HM04')) ctx.inventory.tms.push('HM04');
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              'SAILOR: Whew! That meal filled me up with muscular power!',
              'You look like a tough trainer. Take this HM04 STRENGTH!',
              'Use STRENGTH to push heavy boulders out of your way in caves and routes!',
            ],
            targetNpc.speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('💪 Received HM04 STRENGTH from Olivine Sailor!');
            }
          );
          return true;
        }
        ctx.openDialogue(
          ['SAILOR: Muscle through any boulder blocking your path with STRENGTH!'],
          targetNpc.speaker
        );
        return true;
      },
    },

    // CianwoodGymGuideScript (Poké Center): congratulates once Chuck is beaten, else the advice pages.
    {
      npcIds: ['cianwood_poke_center_gym_guide_5_3'],
      handler: (targetNpc, _map, ctx) => {
        const won = ctx.storyFlags.has('chuck_defeated') || ctx.inventory.badges.includes('storm');
        ctx.openDialogue(won ? [`${ctx.playerName}! You won!`, 'I could tell by looking at you!'] : [...targetNpc.pages!], targetNpc.speaker);
        return true;
      },
    },

    // 5. Olivine Good Rod Guru (`scripts/pokecrystal_raw/maps__OlivineGoodRodHouse.asm`)
    {
      npcIds: ['good_rod_guru'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || '🎣 FISHING GURU';
        if (ctx.storyFlags.has('has_good_rod') || ctx.storyFlags.has('EVENT_GOT_GOOD_ROD')) {
          ctx.openDialogue([...GOOD_ROD_GURU_AFTER_TEXT], speaker);
          return true;
        }
        const grantGoodRod = () => {
          ctx.storyFlags.add('has_good_rod');
          ctx.storyFlags.add('EVENT_GOT_GOOD_ROD');
          if (ctx.addOverworldItemToInventory) {
            ctx.addOverworldItemToInventory('good_rod');
          } else {
            if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
            if (!ctx.inventory.keyItems.includes('good_rod')) ctx.inventory.keyItems.push('good_rod');
          }
          ctx.audioManager?.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              ...GOOD_ROD_GURU_YES_TEXT,
              `${ctx.playerName} received GOOD ROD!`,
              ...GOOD_ROD_GURU_GAVE_TEXT,
            ],
            speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('🎣 Received GOOD ROD from Fishing Guru!');
            }
          );
        };
        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue([...GOOD_ROD_GURU_OFFER_TEXT], speaker, (choice) => {
            if (choice === 'YES') {
              grantGoodRod();
            } else {
              ctx.openDialogue([...GOOD_ROD_GURU_NO_TEXT], speaker);
            }
          });
        } else {
          grantGoodRod();
        }
        return true;
      },
    },

    // Ecruteak Itemfinder House (`scripts/pokecrystal_raw/maps__EcruteakItemfinderHouse.asm`)
    {
      npcIds: ['item_man'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || '🔍 ITEM COLLECTOR';
        if (ItemfinderRadar.hasItemfinder(ctx.inventory, ctx.storyFlags)) {
          ctx.openDialogue([...ITEMFINDER_EXPLANATION_TEXT], speaker);
          return true;
        }
        const grantItemfinder = () => {
          ctx.storyFlags.add(ItemfinderRadar.EVENT_FLAG);
          if (ctx.addOverworldItemToInventory) {
            ctx.addOverworldItemToInventory('itemfinder');
          } else {
            if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
            if (!ItemfinderRadar.hasItemfinder(ctx.inventory)) ctx.inventory.keyItems.push('itemfinder');
          }
          ctx.audioManager?.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              ...ITEMFINDER_TRUE_SPIRIT_TEXT,
              `${ctx.playerName} received ITEMFINDER!`,
              ...ITEMFINDER_EXPLANATION_TEXT,
            ],
            speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('📡 Received ITEMFINDER!');
            }
          );
        };
        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue([...ITEMFINDER_ADVENTURE_TEXT], speaker, (choice) => {
            if (choice === 'YES') {
              grantItemfinder();
            } else {
              ctx.openDialogue([...ITEMFINDER_NO_TEXT], speaker);
            }
          });
        } else {
          grantItemfinder();
        }
        return true;
      },
    },

    // 6. Route 39 Moomoo Farm: Pasture Miltank, Moomoo, Farmer's Wife & Dairy Farmer Shop
    {
      npcIds: ['route_39_miltank_1', 'route_39_miltank_2', 'route_39_miltank_3', 'route_39_miltank_4'],
      handler: (targetNpc, _map, ctx) => {
        BattleAudio.playCry('miltank');
        ctx.openDialogue(['MILTANK: Mooo!'], targetNpc.speaker);
        return true;
      },
    },
    {
      npcIds: ['moomoo_miltank'],
      handler: (targetNpc, _map, ctx) => {
        if (
          ctx.storyFlags.has('moomoo_healed') ||
          ctx.storyFlags.has('EVENT_HEALED_MOOMOO') ||
          ctx.storyFlags.has('miltank_cured')
        ) {
          BattleAudio.playCry('miltank');
          ctx.openDialogue(['MILTANK: Mooo! (Moomoo is bursting with energy and happiness!)'], targetNpc.speaker);
          return true;
        }
        const berries = ctx.inventory.berries || {};
        const berryKey = Object.keys(berries).find((k) => (berries[k] || 0) > 0);
        const hasBerryBucket = berryKey && (berries[berryKey] || 0) > 0;
        const hasLegacyBerry = (ctx.inventory.items?.['berry'] || 0) > 0;

        if (hasBerryBucket || hasLegacyBerry) {
          if (hasBerryBucket && berryKey) {
            berries[berryKey] = (berries[berryKey] || 0) - 1;
            if (berries[berryKey] <= 0) delete berries[berryKey];
          } else if (hasLegacyBerry && ctx.inventory.items) {
            ctx.inventory.items['berry'] = (ctx.inventory.items['berry'] ?? 0) - 1;
          }

          let fedCount = 0;
          for (let i = 6; i >= 1; i--) {
            if (ctx.storyFlags.has(`moomoo_berries_${i}`)) {
              fedCount = i;
              break;
            }
          }
          const nextFed = fedCount + 1;
          for (let i = 1; i <= 6; i++) {
            ctx.storyFlags.delete(`moomoo_berries_${i}`);
          }

          const pages = [
            'MILTANK: …Moo…',
            'Its cry is weak…',
            `${ctx.playerName} gave a BERRY to MILTANK.`,
          ];

          if (nextFed >= 7) {
            ctx.storyFlags.add('moomoo_healed');
            ctx.storyFlags.add('EVENT_HEALED_MOOMOO');
            ctx.storyFlags.add('miltank_cured');
            ctx.missionManager?.checkStoryFlags?.(ctx.storyFlags);
            BattleAudio.playCry('miltank');
            BattleAudio.playMenuSound('HEAL');
            pages.push('MILTANK became totally healthy!', 'MILTANK: Mooo!');
            ctx.openDialogue(
              pages,
              targetNpc.speaker,
              () => { ctx.saveCurrentGame(); ctx.showToast('🐮 Moomoo Miltank was restored to full health!'); }
            );
            return true;
          }

          ctx.storyFlags.add(`moomoo_berries_${nextFed}`);
          if (nextFed === 3) {
            pages.push('MILTANK became a little healthier!');
          } else if (nextFed === 5) {
            pages.push('MILTANK became quite healthy!');
          }
          BattleAudio.playSlowCry('miltank');
          ctx.openDialogue(pages, targetNpc.speaker, () => { ctx.saveCurrentGame(); });
          return true;
        }
        BattleAudio.playSlowCry('miltank');
        ctx.openDialogue(
          [
            'MILTANK: …Moo… (Its cry is weak… It needs sweet BERRIES to recover!)',
            `${ctx.playerName} has no BERRIES…`,
          ],
          targetNpc.speaker
        );
        return true;
      },
    },
    {
      npcIds: ['farmer_wife'],
      handler: (targetNpc, _map, ctx) => {
        if (!ctx.storyFlags.has('moomoo_healed')) {
          ctx.openDialogue(["FARMER'S WIFE: Our milk even goes out to KANTO. So if our own MILTANK won't give us any milk, we're in trouble."], targetNpc.speaker);
          return true;
        }
        if (!ctx.storyFlags.has('has_tm13_snore')) {
          ctx.storyFlags.add('has_tm13_snore');
          ctx.storyFlags.add('EVENT_GOT_TM13_SNORE_FROM_MOOMOO_FARM');
          if (!ctx.inventory.tms) ctx.inventory.tms = [];
          if (!ctx.inventory.tms.includes('TM13')) ctx.inventory.tms.push('TM13');
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            ["FARMER'S WIFE: You fixed our MILTANK, hon. Now it gives MOOMOO MILK again. Here's somethin' fer your trouble!", "That there's TM13 SNORE! It's a rare move that only works while the POKéMON is asleep."],
            targetNpc.speaker,
            () => { ctx.saveCurrentGame(); ctx.showToast('🐮 Received TM13 SNORE!'); }
          );
          return true;
        }
        ctx.openDialogue(["FARMER'S WIFE: Keeping up with a POKéMON that only attacks in its sleep isn't easy, hon!"], targetNpc.speaker);
        return true;
      },
    },
    {
      npcIds: ['dairy_farmer'],
      handler: (targetNpc, _map, ctx) => {
        if (!ctx.storyFlags.has('moomoo_healed')) {
          ctx.storyFlags.add('EVENT_TALKED_TO_FARMER_ABOUT_MOOMOO');
          ctx.openDialogue(['DAIRY FARMER: Our Moomoo in the barn is sick… Feed it sweet BERRYS to nurse it back to health!'], targetNpc.speaker);
          return true;
        }
        if (!ctx.storyFlags.has('has_tm13_snore')) {
          ctx.storyFlags.add('has_tm13_snore');
          ctx.storyFlags.add('EVENT_GOT_TM13_SNORE_FROM_MOOMOO_FARM');
          if (!ctx.inventory.tms) ctx.inventory.tms = [];
          if (!ctx.inventory.tms.includes('TM13')) ctx.inventory.tms.push('TM13');
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            ['DAIRY FARMER: You healed our Moomoo? Bless your kind heart!', 'Take this TM13 SNORE as a token of our appreciation!'],
            targetNpc.speaker,
            () => { ctx.saveCurrentGame(); ctx.showToast('🐮 Received TM13 SNORE from Dairy Farmer!'); }
          );
          return true;
        }
        if (ctx.inventory.money >= 500) {
          ctx.inventory.money -= 500;
          if (!ctx.inventory.items) ctx.inventory.items = {};
          ctx.inventory.items['moomoo-milk'] = (ctx.inventory.items['moomoo-milk'] || 0) + 1;
          BattleAudio.playMenuSound('CONFIRM');
          ctx.openDialogue(
            ["DAIRY FARMER: How'd you like my MOOMOO MILK? It's my pride and joy! Give it to POKéMON to restore 100 HP!", "Here ya go! Drink up'n enjoy! (Purchased 1x MOOMOO MILK for ¥500)"],
            targetNpc.speaker,
            () => { ctx.saveCurrentGame(); ctx.showToast('🥛 Purchased MOOMOO MILK for ¥500!'); }
          );
          return true;
        }
        BattleAudio.playMenuSound('CANCEL');
        ctx.openDialogue(["DAIRY FARMER: Sorry, there. No cash, no sale! Come back when you have ¥500 for MOOMOO MILK!"], targetNpc.speaker);
        return true;
      },
    },

    // 7. Cianwood Pharmacy: SecretPotion (maps/CianwoodPharmacy.asm)
    {
      actions: ['PHARMACY_SECRET_POTION_EVENT'],
      handler: (targetNpc, _map, ctx) => {
        const hasGotSecretPotion =
          ctx.storyFlags.has('has_secret_potion') ||
          ctx.storyFlags.has('EVENT_GOT_SECRETPOTION_FROM_PHARMACY') ||
          ctx.storyFlags.has('amphy_cured');
        if (hasGotSecretPotion) {
          ctx.openDialogue(
            ['PHARMACIST: My SECRETPOTION is potent! It will cure any illness, guaranteed.'],
            targetNpc.speaker,
            () => ctx.openMart(_map.id, martForClerk(targetNpc.id, ctx.storyFlags))
          );
        } else if (!ctx.storyFlags.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')) {
          ctx.openMart(_map.id, martForClerk(targetNpc.id, ctx.storyFlags));
        } else {
          ctx.storyFlags.add('has_secret_potion');
          ctx.storyFlags.add('EVENT_GOT_SECRETPOTION_FROM_PHARMACY');
          if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
          if (!ctx.inventory.keyItems.includes('SecretPotion')) ctx.inventory.keyItems.push('SecretPotion');
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              'PHARMACIST: Ah, you came all the way from OLIVINE? The lighthouse POKéMON is sick?',
              'Take this! It is our ancient SECRETPOTION! It was brewed with 500 years of herbal knowledge.',
              `${ctx.playerName} received the SECRETPOTION!`,
            ],
            targetNpc.speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('💊 Received SECRETPOTION from Cianwood Pharmacist!');
            }
          );
        }
        return true;
      },
    },

    // 8. Olivine Lighthouse: Amphy & Jasmine Healing
    {
      actions: ['AMPHY_EVENT'],
      handler: (targetNpc, _map, ctx) => {
        if (ctx.storyFlags.has('amphy_cured')) {
          BattleAudio.playCry('ampharos');
          if (targetNpc.id === 'lighthouse_jasmine') {
            ctx.openDialogue([
              'AMPHAROS: Palu! Palulu! (Amphy is radiating brilliant light, glowing happily!)',
              'JASMINE: Amphy is all better now! I am heading back to OLIVINE GYM. Let us battle there!',
            ], targetNpc.speaker);
            return true;
          }
          ctx.openDialogue(['AMPHAROS: Palu! Palulu! (Amphy is radiating brilliant light, glowing happily!)'], '💡 AMPHAROS');
          return true;
        }

        const hasSecretPotion =
          ctx.storyFlags.has('has_secret_potion') ||
          (ctx.inventory?.keyItems && ctx.inventory.keyItems.some((k) => k.toLowerCase().includes('secretpotion'))) ||
          (ctx.inventory?.items && ctx.inventory.items['secretpotion']);

        if (hasSecretPotion) {
          ctx.audioManager.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          BattleAudio.playCry('ampharos');

          ctx.openDialogue([
            'JASMINE: …Will that medicine cure AMPHY?',
            `${ctx.playerName} handed over the SECRETPOTION to JASMINE!`,
            'JASMINE: …Um, please do not be offended… AMPHY will not take anything from anyone but me…',
            'AMPHY swallowed the medicine… Suddenly, its tail began to glow brightly with radiant light!',
            'AMPHAROS: Palu! Paluluuu!',
            'JASMINE: …Oh, I am so relieved… This is just so wonderful… Thank you so very, very much.',
            '…I will return to the GYM in OLIVINE CITY right away. Please come challenge me there for a real GYM battle!',
          ], targetNpc.speaker, () => {
            ctx.storyFlags.add('amphy_cured');
            ctx.storyFlags.add('EVENT_JASMINE_RETURNED_TO_GYM');
            ctx.storyFlags.delete('has_secret_potion');
            if (ctx.inventory?.keyItems) {
              ctx.inventory.keyItems = ctx.inventory.keyItems.filter((k) => !k.toLowerCase().includes('secretpotion'));
            }
            if (ctx.inventory?.items && ctx.inventory.items['secretpotion']) delete ctx.inventory.items['secretpotion'];

            const mapNpcs = ctx.npcsByMap?.['olivine_lighthouse_6f'];
            const jasmineNpc = mapNpcs?.find((n) => n.id === 'lighthouse_jasmine') ?? (targetNpc.id === 'lighthouse_jasmine' ? targetNpc : undefined);
            if (mapNpcs && jasmineNpc) {
              const facing: Direction = ctx.player?.direction ?? 'UP';
              const steps = JASMINE_LIGHTHOUSE_LEAVE_STEPS[facing] ?? JASMINE_LIGHTHOUSE_LEAVE_STEPS.UP;
              void walkOffThenRemove(ctx as any, 'olivine_lighthouse_6f', [{ npc: jasmineNpc, steps }]);
            }

            ctx.saveCurrentGame();
            ctx.showToast('✨ Amphy recovered! Leader Jasmine returned to Olivine Gym!');
          });
          return true;
        }

        BattleAudio.playSlowCry('ampharos');
        if (targetNpc.id === 'lighthouse_jasmine') {
          ctx.storyFlags.add('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS');
        }
        ctx.openDialogue([
          'JASMINE: …Amphy used to shine so brightly to guide ships across the dark sea…',
          "It is so weak and feverish… I will not leave its side until it gets better.",
          'I heard there is a pharmacy in CIANWOOD CITY across the sea that carries miracle medicine…',
          'AMPHAROS: …Palu… (It looks pale and feverish…)',
        ], targetNpc.speaker);
        return true;
      },
    },

    // 9-13. Union Cave Lapras, Violet City & Azalea Town Service Interactions
    ...getVioletAndAzaleaServiceInteractions(),
  ];
}
