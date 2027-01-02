import { describe, expect, it } from 'vitest';
import {
    BAR_TOP,
    FIXED_DT,
    FONT_LIVES,
    INVULN_BLINK_ALPHA,
    INVULN_BLINK_S,
    INVULN_SEC,
    LIVES,
    LIVES_Y,
    PLAYER_H,
} from '../params';
import { type Bullet, warnTilt } from './bullets';
import { invulnAlpha, pulsedWarnTriangle, shouldHitShake } from './effects';
import { livesDisplay } from './layout';
import { createSim, resolveHits, stepSim, type Sim } from './sim';

const idle = () => 0;
const quiet = (s: Sim) => {
    s.field.spawnTimer = 1e9;
    return s;
};
const bulletOn = (s: Sim): Bullet => ({ x: s.player.x, y: s.player.y - 10, vx: 0, vy: 0 });
const frame = (s: Sim, dt = 1 / 60) => stepSim(s, 0, 0, dt, idle);

describe('createSim lives', () => {
    it('starts a run with LIVES lives and no invulnerability', () => {
        const s = createSim(528);
        expect(LIVES).toBe(3);
        expect(s.lives).toBe(3);
        expect(s.invuln).toBe(0);
    });
});

describe('resolveHits', () => {
    it('removes the touching bullet, costs one life and starts the invulnerability when lives remain', () => {
        const s = quiet(createSim(528));
        s.field.bullets.push(bulletOn(s));
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(2);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.field.bullets).toHaveLength(0);
    });

    it('is fatal when the hit takes the last life', () => {
        const s = quiet(createSim(528));
        s.lives = 1;
        s.field.bullets.push(bulletOn(s));
        expect(resolveHits(s)).toBe(true);
        expect(s.lives).toBe(0);
    });

    it('costs only one life when two bullets touch in the same frame, and removes both', () => {
        const s = quiet(createSim(528));
        s.field.bullets.push(bulletOn(s), bulletOn(s));
        resolveHits(s);
        expect(s.lives).toBe(2);
        expect(s.field.bullets).toHaveLength(0);
    });

    it('leaves bullets that do not touch the player alone', () => {
        const s = quiet(createSim(528));
        const far: Bullet = { x: s.player.x + 100, y: s.player.y - 10, vx: 0, vy: 0 };
        s.field.bullets.push(bulletOn(s), far);
        resolveHits(s);
        expect(s.field.bullets).toEqual([far]);
    });

    it('lets bullets pass through while invulnerable: no life lost, bullet kept', () => {
        const s = quiet(createSim(528));
        s.invuln = 0.5;
        s.field.bullets.push(bulletOn(s));
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(3);
        expect(s.field.bullets).toHaveLength(1);
    });

    it('does nothing when no bullet touches', () => {
        const s = quiet(createSim(528));
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(3);
        expect(s.invuln).toBe(0);
    });
});

describe('stepSim with lives', () => {
    it('keeps playing after a hit that leaves lives (outcome stays null)', () => {
        const s = quiet(createSim(528));
        s.field.bullets.push(bulletOn(s));
        frame(s); // two fixed steps: the hit in the first one, the invulnerability ticks from the second
        expect(s.outcome).toBeNull();
        expect(s.lives).toBe(2);
        expect(s.invuln).toBeCloseTo(INVULN_SEC - FIXED_DT, 10);
    });

    it('ends with hit on the third hit, each separated by the invulnerability', () => {
        const s = quiet(createSim(528));
        for (let n = 0; n < 3; n++) {
            s.invuln = 0;
            s.field.bullets.push(bulletOn(s));
            frame(s);
        }
        expect(s.lives).toBe(0);
        expect(s.outcome).toBe('hit');
    });

    it('counts the invulnerability down by dt each frame and never below 0', () => {
        const s = quiet(createSim(528));
        s.invuln = INVULN_SEC;
        frame(s, 0.5);
        expect(s.invuln).toBeCloseTo(1.0, 10);
        frame(s, 2);
        expect(s.invuln).toBe(0);
    });

    it('does not count a hit on the step the invulnerability runs out at exactly 0 as invulnerable', () => {
        const s = quiet(createSim(528));
        s.invuln = FIXED_DT;
        s.field.bullets.push(bulletOn(s));
        frame(s, FIXED_DT);
        expect(s.lives).toBe(2); // invuln hit 0 in step 2, so this step's hit counts
    });

    it('is still invulnerable when a little time remains after the countdown', () => {
        const s = quiet(createSim(528));
        s.invuln = FIXED_DT * 2;
        s.field.bullets.push(bulletOn(s));
        frame(s, FIXED_DT);
        expect(s.lives).toBe(3);
        expect(s.field.bullets).toHaveLength(1);
    });

    it('lets the next frames bullet pass through after a hit: still 2 lives, the bullet stays', () => {
        const s = quiet(createSim(528));
        s.field.bullets.push(bulletOn(s));
        frame(s); // the hit in the first step; the invulnerability ticks down in three steps by now
        s.field.bullets.push(bulletOn(s));
        frame(s);
        expect(s.lives).toBe(2);
        expect(s.field.bullets).toHaveLength(1);
        expect(s.invuln).toBeCloseTo(INVULN_SEC - 3 * FIXED_DT, 10);
    });

    it('is a clear when a non-fatal hit and reaching the goal height come in the same frame', () => {
        const s = quiet(createSim(528));
        s.viewTop = s.goalY - 300;
        s.player.y = s.goalY;
        s.player.onGround = true;
        s.field.bullets.push(bulletOn(s));
        frame(s);
        expect(s.outcome).toBe('clear');
        expect(s.lives).toBe(2);
        expect(s.field.bullets).toHaveLength(0);
    });

    it('is a hit when the fatal hit and reaching the goal height come in the same frame', () => {
        const s = quiet(createSim(528));
        s.lives = 1;
        s.viewTop = s.goalY - 300;
        s.player.y = s.goalY;
        s.player.onGround = true;
        s.field.bullets.push(bulletOn(s));
        frame(s);
        expect(s.outcome).toBe('hit');
    });

    it('is left-behind when a non-fatal hit and falling behind come in the same frame', () => {
        const s = quiet(createSim(528));
        s.player.y = 528 + PLAYER_H + 5;
        s.player.onGround = false;
        s.field.bullets.push({ x: s.player.x, y: s.player.y - PLAYER_H, vx: 0, vy: 0 });
        frame(s);
        expect(s.outcome).toBe('left-behind');
        expect(s.lives).toBe(2);
        expect(s.field.bullets).toHaveLength(0);
    });

    it('is a hit when the fatal hit and falling behind come in the same frame', () => {
        const s = quiet(createSim(528));
        s.lives = 1;
        s.player.y = 528 + PLAYER_H + 5;
        s.player.onGround = false;
        s.field.bullets.push({ x: s.player.x, y: s.player.y - PLAYER_H, vx: 0, vy: 0 });
        frame(s);
        expect(s.outcome).toBe('hit');
    });

    it('ends left-behind at once even with all lives left', () => {
        const s = quiet(createSim(528));
        s.player.y = 528 + PLAYER_H + 5;
        s.player.onGround = false;
        frame(s);
        expect(s.outcome).toBe('left-behind');
        expect(s.lives).toBe(LIVES);
    });
});

describe('invulnAlpha', () => {
    it('is full when not invulnerable', () => {
        expect(invulnAlpha(0)).toBe(1);
    });

    it('starts full and blinks every 0.1 s: elapsed 0 -> 1, 0.05 -> 1, 0.15 -> faint, 0.25 -> 1', () => {
        expect(invulnAlpha(INVULN_SEC)).toBe(1);
        expect(invulnAlpha(INVULN_SEC - 0.05)).toBe(1);
        expect(invulnAlpha(INVULN_SEC - 0.15)).toBe(INVULN_BLINK_ALPHA);
        expect(invulnAlpha(INVULN_SEC - 0.25)).toBe(1);
    });
});

describe('shouldHitShake', () => {
    it('shakes only when a life was lost and the run goes on', () => {
        expect(shouldHitShake(3, 2, null)).toBe(true);
        expect(shouldHitShake(1, 0, 'hit')).toBe(false); // the failure cue instead
        expect(shouldHitShake(2, 1, 'clear')).toBe(false);
        expect(shouldHitShake(2, 1, 'left-behind')).toBe(false);
        expect(shouldHitShake(3, 3, null)).toBe(false);
    });
});

describe('parameter values from the spec', () => {
    it('pins the invulnerability timing: 1.5 s, a blink every 0.1 s, faint at 0.3', () => {
        expect(INVULN_SEC).toBe(1.5);
        expect(INVULN_BLINK_S).toBe(0.1);
        expect(INVULN_BLINK_ALPHA).toBe(0.3);
    });
});

describe('livesDisplay', () => {
    it('always shows LIVES hearts: kept first, lost the rest', () => {
        expect(livesDisplay(3)).toEqual({ kept: '♥♥♥', lost: '' });
        expect(livesDisplay(2)).toEqual({ kept: '♥♥', lost: '♥' });
        expect(livesDisplay(1)).toEqual({ kept: '♥', lost: '♥♥' });
        expect(livesDisplay(0)).toEqual({ kept: '', lost: '♥♥♥' });
    });

    it('clamps out-of-range lives', () => {
        expect(livesDisplay(-1)).toEqual({ kept: '', lost: '♥♥♥' });
        expect(livesDisplay(9)).toEqual({ kept: '♥♥♥', lost: '' });
    });
});

describe('hearts layout', () => {
    it('keeps the hearts clear of the strongest-pulsed, most tilted warning triangle (top edge below 28)', () => {
        const heartsBottom = 28; // the spec's glyph bottom: LIVES_Y + 22
        expect(LIVES_Y).toBe(6);
        expect(FONT_LIVES).toBe(18);
        const tilt = warnTilt({ vx: 110, vy: 200 }); // the most tilted warning at 0 m: about 28.8 degrees
        const top = Math.min(...pulsedWarnTriangle(346, tilt, 1.25).map((p) => p[1]));
        expect(top).toBeGreaterThan(heartsBottom);
        expect(heartsBottom).toBeLessThan(BAR_TOP); // the layout does not depend on the screen height
    });
});
