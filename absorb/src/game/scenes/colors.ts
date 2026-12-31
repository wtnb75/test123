import { POWERUP_COLOR } from '../logic/constants';

/** Body colours of each enemy kind, shared by the play scene and the game-over breakdown. */
export const KIND_COLORS = {
    grunt: 0x66bb6a,
    shooter: 0xffa726,
    heavy: 0xab47bc,
    rammer: 0xef5350,
    // A deeper blue than the field and release cyan, so a splitter never reads as the player's own.
    splitter: 0x42a5f5,
    // Olive lime, apart from the grunt's green and the boss's amber; the silver shield sets it apart as well.
    armored: 0xafb42b,
    // Plain grey hull; its cargo shows as a mark in that kind's colour.
    carrier: 0x90a4ae,
    // A blue-violet, away from the heavy's magenta-purple; the flat ellipse sets it apart by shape as well.
    leech: 0x7c4dff,
    boss: 0xffd54f
} as const;

export const cssColor = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

/** Colours of the play area and the HUD, shared by the scene and its drawing modules. */
export const COLORS = {
    player: 0xffffff,
    text: 0xffffff,
    field: 0x4dd0e1,
    enemyBullet: 0xff5252,
    releaseBullet: 0x80ffea,
    ...KIND_COLORS,
    bossCore: 0x5d4037,
    warn: 0xffffff,
    gaugeBack: 0x263238,
    gaugeFill: 0x4dd0e1,
    explosion: 0xffcc80,
    /** The armored enemy's shield. */
    shield: 0xeceff1,
    /** The carrier's reward item, the boosted field's edge and the pickup ring. */
    powerup: POWERUP_COLOR,
    childOutline: 0xffffff,
    leechEye: 0x1a0f4d,
    /** The stock particles along a leech's tether: lighter than the leech body. */
    leechParticle: 0xe1bee7,
    gaugeDrained: 0xff5252
};

export const TEXT_CSS_COLOR = cssColor(COLORS.text);
export const FIELD_CSS_COLOR = cssColor(COLORS.field);
export const BOSS_CSS_COLOR = cssColor(COLORS.boss);
