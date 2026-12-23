import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { AudioManager } from '../../src/audio/AudioManager';
import { MAP_BGM_TABLE, type BgmTrackId } from '../../src/audio/mapBgmTable';
import { ChiptuneSynthesizer } from '../../src/audio/ChiptuneSynthesizer';

const ROOT = path.resolve(__dirname, '../..');
const BGM_DIR = path.join(ROOT, 'public/assets/audio/bgm');
const MAPS_ASM_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/data__maps__maps.asm');
const THEME_ASM_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/audio__music__battletowertheme.asm');

function readMapsAsmMusicTable(): Map<string, string> {
  const src = fs.readFileSync(MAPS_ASM_PATH, 'utf8');
  const mapMusic = new Map<string, string>();
  for (const line of src.split(/\r?\n/)) {
    const match = line.match(/^\s*map\s+([A-Za-z0-9_]+),\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*(MUSIC_[A-Z0-9_]+)/);
    if (match) {
      mapMusic.set(match[1], match[2]);
    }
  }
  return mapMusic;
}

describe('Battle Tower Theme BGM (canonical audio__music__battletowertheme.asm)', () => {
  const mapsAsmMusic = readMapsAsmMusicTable();
  const battleTowerVariants: Array<{
    asmName: string;
    mapId: string;
    expectedAsmMusic: string;
    expectedTrack: BgmTrackId | null;
    presentInTable: boolean;
  }> = [
    {
      asmName: 'BattleTowerOutside',
      mapId: 'battle_tower_outside',
      expectedAsmMusic: 'MUSIC_BATTLE_TOWER_THEME',
      expectedTrack: 'bgm_battle_tower_theme',
      presentInTable: true,
    },
    {
      asmName: 'BattleTower1F',
      mapId: 'battle_tower_lobby',
      expectedAsmMusic: 'MUSIC_BATTLE_TOWER_LOBBY',
      expectedTrack: 'bgm_violet_city',
      presentInTable: true,
    },
    {
      asmName: 'Route40BattleTowerGate',
      mapId: 'route_40_battle_tower_gate',
      expectedAsmMusic: 'MUSIC_ROUTE_36',
      expectedTrack: 'bgm_route_29',
      presentInTable: true,
    },
    {
      asmName: 'BattleTowerBattleRoom',
      mapId: 'battle_tower_battle_room',
      expectedAsmMusic: 'MUSIC_BATTLE_TOWER_THEME',
      expectedTrack: null,
      presentInTable: false,
    },
    {
      asmName: 'BattleTowerHallway',
      mapId: 'battle_tower_hallway',
      expectedAsmMusic: 'MUSIC_BATTLE_TOWER_THEME',
      expectedTrack: null,
      presentInTable: false,
    },
    {
      asmName: 'BattleTowerElevator',
      mapId: 'battle_tower_elevator',
      expectedAsmMusic: 'MUSIC_NONE',
      expectedTrack: null,
      presentInTable: false,
    },
  ];

  it.each(battleTowerVariants)(
    'matches maps.asm for $asmName ($expectedAsmMusic)',
    ({ asmName, mapId, expectedAsmMusic, expectedTrack, presentInTable }) => {
      expect(mapsAsmMusic.get(asmName)).toBe(expectedAsmMusic);

      if (presentInTable) {
        expect(MAP_BGM_TABLE[mapId]).toBe(expectedTrack);
        const audio = new AudioManager();
        expect(audio.getTrackForMap(mapId)).toBe(expectedTrack);
        if (expectedAsmMusic === 'MUSIC_BATTLE_TOWER_THEME') {
          expect(MAP_BGM_TABLE[mapId]).toBe('bgm_battle_tower_theme');
        } else {
          expect(MAP_BGM_TABLE[mapId]).not.toBe('bgm_battle_tower_theme');
        }
      } else {
        expect(MAP_BGM_TABLE[mapId]).toBeUndefined();
      }
    }
  );

  it('ships non-empty bgm_battle_tower_theme.mp3 and .webm assets and resolves sources via AudioManager', () => {
    const audio = new AudioManager();
    const sources = audio.getTrackSources('bgm_battle_tower_theme');
    expect(sources).toEqual([
      './assets/audio/bgm/bgm_battle_tower_theme.webm',
      './assets/audio/bgm/bgm_battle_tower_theme.mp3',
    ]);

    for (const ext of ['webm', 'mp3'] as const) {
      const filePath = path.join(BGM_DIR, `bgm_battle_tower_theme.${ext}`);
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(10_000);
    }
  });

  it('keeps every bgm track referenced in MAP_BGM_TABLE present on disk (.mp3 and .webm)', () => {
    const uniqueTracks = new Set(Object.values(MAP_BGM_TABLE));
    for (const trackId of uniqueTracks) {
      for (const ext of ['webm', 'mp3'] as const) {
        const filePath = path.join(BGM_DIR, `${trackId}.${ext}`);
        expect(fs.existsSync(filePath), `Missing ${filePath}`).toBe(true);
      }
    }
  });

  it('switches AudioManager active track when entering battle_tower_outside and leaving to the gate', () => {
    const audio = new AudioManager();
    audio.setMuted(true);

    audio.playMapBgm('route_40_battle_tower_gate');
    expect(audio.getCurrentTrackId()).toBe('bgm_route_29');

    audio.playMapBgm('battle_tower_outside');
    expect(audio.getCurrentTrackId()).toBe('bgm_battle_tower_theme');
    expect(audio.getLastOverworldTrackId()).toBe('bgm_battle_tower_theme');

    audio.playMapBgm('battle_tower_lobby');
    expect(audio.getCurrentTrackId()).toBe('bgm_violet_city');
  });

  it('exposes a dedicated 4-channel ChiptuneSynthesizer pattern matching the vendored asm source', () => {
    expect(fs.existsSync(THEME_ASM_PATH)).toBe(true);
    const asm = fs.readFileSync(THEME_ASM_PATH, 'utf8');
    expect(asm).toContain('Music_BattleTowerTheme_Ch1:');
    expect(asm).toContain('Music_BattleTowerTheme_Ch2:');
    expect(asm).toContain('Music_BattleTowerTheme_Ch3:');
    expect(asm).toContain('Music_BattleTowerTheme_Ch4:');

    const synth = new ChiptuneSynthesizer();
    const pattern = synth.getPatternForTrack('bgm_battle_tower_theme');
    expect(pattern.id).toBe('bgm_battle_tower_theme');
    expect(pattern.bpm).toBe(136);
    expect(pattern.steps.length).toBeGreaterThanOrEqual(32);
    expect(pattern.steps.some((s) => Boolean(s.pulse1))).toBe(true);
    expect(pattern.steps.some((s) => Boolean(s.pulse2))).toBe(true);
    expect(pattern.steps.some((s) => Boolean(s.wave))).toBe(true);
    expect(pattern.steps.some((s) => Boolean(s.noise))).toBe(true);
  });
});
