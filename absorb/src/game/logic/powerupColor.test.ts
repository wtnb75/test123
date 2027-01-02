import { describe, expect, it } from 'vitest';
import { COLORS, KIND_COLORS } from '../scenes/colors';
import { POWERUP_DAMAGE_COLOR, POWERUP_RADIUS_COLOR } from './constants';

// docs/spec/powerup.md: each kind's colour (its item, boosted edge and pickup ring) must be told apart from every
// enemy kind's colour and the other things on the play area, and the two kinds from each other.

const channels = (c: number): [number, number, number] => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
const distance = (a: number, b: number): number => {
    const [ar, ag, ab] = channels(a);
    const [br, bg, bb] = channels(b);
    return Math.hypot(ar - br, ag - bg, ab - bb);
};

const OTHERS = {
    enemyBullet: COLORS.enemyBullet,
    releaseBullet: COLORS.releaseBullet,
    field: COLORS.field,
    player: COLORS.player,
    explosion: COLORS.explosion,
    shield: COLORS.shield
};

const KINDS = { radius: POWERUP_RADIUS_COLOR, damage: POWERUP_DAMAGE_COLOR };

describe.each(Object.entries(KINDS))('the reward colour of the %s kind', (_kind, colour) => {
    it.each(Object.entries(KIND_COLORS))('is at least 60 apart (RGB distance) from the %s colour', (_name, other) => {
        expect(distance(colour, other)).toBeGreaterThanOrEqual(60);
    });

    it.each(Object.entries(OTHERS))('is at least 60 apart (RGB distance) from the %s colour', (_name, other) => {
        expect(distance(colour, other)).toBeGreaterThanOrEqual(60);
    });
});

describe('the two reward colours', () => {
    it('are at least 60 apart (RGB distance) from each other', () => {
        expect(distance(POWERUP_RADIUS_COLOR, POWERUP_DAMAGE_COLOR)).toBeGreaterThanOrEqual(60);
    });
});
