import type { CellKind, Terrain } from './board';
import { BOSS_RADIUS, ENEMY_RADIUS, FAST_RADIUS, FLYER_RADIUS, TANK_RADIUS } from './config';
import type { EnemyKind } from './wave';

// Visual definitions for the neon look (docs/spec.md 演出・UI / 地形の見た目).
// Pure data so unit tests can pin that every terrain, building and enemy kind
// has its own shape-and-colour identity, and the Scenes draw from the same tables.

export type BuildingKind = Exclude<CellKind, 'empty'>;

export type TerrainShape = 'plain' | 'rock' | 'swamp';
export type BuildingShape = 'bricks' | 'cannon' | 'snowflake' | 'burst';
export type EnemyShape = 'circle' | 'diamond';

export interface KindLook<Shape extends string> {
    /** The shape drawn for this kind; tells kinds apart without relying on colour. */
    readonly shape: Shape;
    /** Main fill / line colour. */
    readonly color: number;
    /** Secondary glow or outline colour. */
    readonly glow: number;
}

export interface BuildingLook extends KindLook<BuildingShape> {
    /** Short common English word on the tool button (docs/spec.md 画面の文字). */
    readonly label: string;
}

export interface EnemyLook extends KindLook<EnemyShape> {
    /** Drawing radius (or diamond corner distance); not used for hit detection. */
    readonly radius: number;
}

export const TERRAIN_LOOK: Readonly<Record<Terrain, KindLook<TerrainShape>>> = {
    plain: { shape: 'plain', color: 0x0c1730, glow: 0x1a2d50 },
    rock: { shape: 'rock', color: 0x96a4cc, glow: 0x3c4a6e },
    swamp: { shape: 'swamp', color: 0x0a3f54, glow: 0x3ff0e0 }
};

export const BUILDING_LOOK: Readonly<Record<BuildingKind, BuildingLook>> = {
    wall: { shape: 'bricks', color: 0x6ea8ff, glow: 0x1c3f7a, label: 'WALL' },
    turret: { shape: 'cannon', color: 0x3ff5ff, glow: 0x0d5870, label: 'SHOT' },
    slow: { shape: 'snowflake', color: 0xc08cff, glow: 0x42256e, label: 'SLOW' },
    splash: { shape: 'burst', color: 0xffb347, glow: 0x6a3a08, label: 'BLAST' }
};

export type ToolKind = BuildingKind | 'sell';

/** Label of the sell tool; the four buildings take their labels from BUILDING_LOOK. */
export const SELL_LABEL = 'SELL';

/** The short common English word shown on a tool button next to its cost. */
export function toolLabel(kind: ToolKind): string {
    return kind === 'sell' ? SELL_LABEL : BUILDING_LOOK[kind].label;
}

export const ENEMY_LOOK: Readonly<Record<EnemyKind, EnemyLook>> = {
    normal: { shape: 'circle', radius: ENEMY_RADIUS, color: 0xff8a50, glow: 0xffc09a },
    fast: { shape: 'circle', radius: FAST_RADIUS, color: 0xffe94a, glow: 0xfff7b0 },
    tank: { shape: 'circle', radius: TANK_RADIUS, color: 0x9b59ff, glow: 0xd0b0ff },
    flyer: { shape: 'diamond', radius: FLYER_RADIUS, color: 0xff8fc7, glow: 0xffd0e8 },
    boss: { shape: 'circle', radius: BOSS_RADIUS, color: 0xff3b4d, glow: 0xff9aa4 }
};

// Board-level colours shared by the Game board and the map thumbnails on Title.
export const BOARD_COLOR = {
    board: 0x070c18,
    start: 0x16d99a,
    startGlow: 0x0a7a58,
    goal: 0xff4d6d,
    goalGlow: 0x8a1c2e,
    rock: TERRAIN_LOOK.rock.color,
    rockEdge: TERRAIN_LOOK.rock.glow,
    swamp: TERRAIN_LOOK.swamp.color,
    swampWave: TERRAIN_LOOK.swamp.glow,
    button: 0x111d33,
    buttonSelected: 0x0d3f66,
    buttonBorder: 0x2c5c8f
} as const;

// Effect and control colours that only the Game/Result scenes use.
export const UI_COLOR = {
    grid: 0x2a4d7a,
    gridGlow: 0x17304f,
    wallBase: 0x101c36,
    turretBase: 0x0d1a30,
    slowBase: 0x17102e,
    splashBase: 0x241706,
    range: BUILDING_LOOK.turret.color,
    slowRange: BUILDING_LOOK.slow.color,
    splashRange: BUILDING_LOOK.splash.color,
    splashRing: 0xff5252,
    slowedEnemy: 0x8ff7ff,
    path: 0xffe066,
    hpBack: 0x000000,
    hp: 0x58e08a,
    shot: 0xffffff,
    shotGlow: 0x8ff7ff,
    invalid: 0xff2d55,
    leak: 0xff2d55,
    killRing: 0xffe066,
    buttonDisabled: 0x090f1c,
    buttonDisabledBorder: 0x1f3148,
    buttonFlash: 0x1f6f96,
    buttonFlashBorder: 0x9ff7ff,
    buttonSelectedBorder: 0x6ff6ff,
    selected: 0xffe066,
    levelPip: 0xfff176,
    heart: 0xff7592,
    coin: 0xffe066,
    coinEdge: 0xb8860b
} as const;
