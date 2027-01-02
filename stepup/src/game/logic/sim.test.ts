import { describe, expect, it } from 'vitest';
import { DT_MAX, FIXED_DT, GOAL_VIEW_MARGIN, PLAYER_H } from '../params';
import type { Bullet } from './bullets';
import { displayMeters } from './difficulty';
import { createPause } from './pause';
import {
    createSim,
    isCleared,
    isLeftBehind,
    judge,
    simMeters,
    startYFor,
    stepSim,
    type Outcome,
    type Sim,
} from './sim';
import { stageDef } from './stages';

const idle = () => 0;
const noBullets = (s: Sim) => {
    s.field.spawnTimer = 1e9; // keep the field quiet
    return s;
};
const bulletOn = (s: Sim): Bullet => ({ x: s.player.x, y: s.player.y - 10, vx: 0, vy: 0 });

describe('createSim', () => {
    it('puts the start ground in the middle of the screen: startY = round(H x 0.5)', () => {
        expect(startYFor(528)).toBe(264);
        expect(startYFor(779)).toBe(390); // 389.5 rounds up
        expect(startYFor(520)).toBe(260);
    });

    it('starts on the ground with the goal 2000 px above (H = 528)', () => {
        const s = createSim(528);
        expect(s).toMatchObject({ startY: 264, goalY: -1736, viewTop: 0, highestFeetY: 264, outcome: null });
        expect(s.player).toMatchObject({ x: 180, y: 264, vy: 0, onGround: true, lock: 0 });
        expect(s.platforms.map((p) => p.kind)).toEqual(['ground', 'goal']);
        expect(simMeters(s)).toBe(0);
    });
});

describe('stepSim', () => {
    it('makes the first button press a jump', () => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 1, 1 / 60, idle);
        expect(s.player.onGround).toBe(false);
        expect(s.player.vy).toBeLessThan(0);
        expect(s.player.lock).toBeGreaterThan(0.28);
    });

    it('scrolls the view up by scrollSpeed x dt (32 px/s at 0 m)', () => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 0, 0.5, idle);
        expect(s.viewTop).toBeCloseTo(-16, 10);
    });

    it('applies the actions first, then counts the lock down: after the first frame the lock is 0.3 - 1/60', () => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 1, 1 / 60, idle);
        expect(s.player.lock).toBeCloseTo(0.3 - 1 / 60, 10);
    });

    it('presses twice in one frame: a jump, then (locked) nothing', () => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 2, 1 / 60, idle);
        expect(s.platforms.filter((p) => p.kind === 'built')).toHaveLength(0);
    });

    it('scrolls by the speed of the current height (100 m -> 37 px/s)', () => {
        const s = noBullets(createSim(528));
        s.highestFeetY = s.startY - 1000; // 100 m
        s.player.y = s.highestFeetY;
        s.player.onGround = false;
        s.viewTop = s.player.y - 300;
        const before = s.viewTop;
        stepSim(s, 0, 0, 0.1, idle);
        expect(s.viewTop).toBeCloseTo(before - 3.7, 8);
    });

    it('turns a warning into a bullet at the top edge of the view it has after scrolling, unmoved that frame', () => {
        const s = noBullets(createSim(528));
        s.field.warns.push({ x: 50, vx: 0, vy: 200, t: 0.01 });
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.field.bullets).toHaveLength(1);
        expect(s.field.bullets[0].y).toBeCloseTo(s.viewTop - 7, 10);
    });

    it('turns a homing bullet toward the player (the player is passed to the bullet step)', () => {
        const s = noBullets(createSim(528));
        s.player.x = 300;
        s.field.bullets.push({ x: 100, y: 0, vx: 0, vy: 200, homingLeft: 0.4 });
        stepSim(s, 0, 0, 0.05, idle);
        const b = s.field.bullets[0];
        expect(b.vx).toBeGreaterThan(0); // the player is to the right
        expect(b.homingLeft).toBeCloseTo(0.35, 10);
    });

    it('records the highest point and the height never goes down', () => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 1, 1 / 60, idle);
        for (let i = 0; i < 30; i++) stepSim(s, 0, 0, 1 / 60, idle); // past the apex (~22 frames), before landing (~45)
        const peak = simMeters(s);
        expect(peak).toBeGreaterThan(10.2); // about 102 px (fixed 1/120 s step)
        expect(peak).toBeLessThan(10.25);
        for (let i = 0; i < 60; i++) stepSim(s, 0, 0, 1 / 60, idle);
        expect(simMeters(s)).toBe(peak);
    });

    it('stops the scroll when the goal is 170 px below the top edge', () => {
        const s = noBullets(createSim(528));
        s.viewTop = s.goalY - GOAL_VIEW_MARGIN + 0.1;
        s.player.y = s.viewTop + 300;
        // small steps keep the run alive for both frames, so the second frame really checks the stop
        stepSim(s, 0, 0, 0.01, idle);
        expect(s.outcome).toBeNull();
        expect(s.viewTop).toBe(s.goalY - 170);
        stepSim(s, 0, 0, 0.01, idle);
        expect(s.outcome).toBeNull();
        expect(s.viewTop).toBe(s.goalY - 170);
        expect(s.viewTop).toBe(-1906); // H = 528: goalY -1736, 170 px below the top edge
    });

    it('does nothing once the run has ended', () => {
        const s = noBullets(createSim(528));
        s.outcome = 'hit';
        const before = JSON.stringify(s);
        stepSim(s, 1, 3, 0.5, idle);
        expect(JSON.stringify(s)).toBe(before);
    });

    it('ends with clear when the player drops onto the goal platform', () => {
        const s = noBullets(createSim(528));
        s.viewTop = s.goalY - 170;
        s.player.y = s.goalY - 1;
        s.player.vy = 200;
        s.player.onGround = false;
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.outcome).toBe('clear');
        expect(s.player.y).toBe(s.goalY);
        expect(displayMeters(simMeters(s), s.stage)).toBe(200);
    });

    it('ends with clear in the air when the feet reach the goal height, with the height at the stage goal', () => {
        for (const [number, goal] of [[1, 200], [2, 220]] as const) {
            const s = noBullets(createSim(528, stageDef(number)));
            s.viewTop = s.goalY - 170;
            s.player.y = s.goalY + 5; // 5 px below the goal line, rising
            s.player.vy = -560;
            s.player.onGround = false;
            stepSim(s, 0, 0, 1 / 60, idle);
            expect(s.outcome).toBe('clear');
            expect(s.player.onGround).toBe(false);
            expect(s.player.y).toBeLessThanOrEqual(s.goalY);
            expect(displayMeters(simMeters(s), s.stage)).toBe(goal);
        }
    });

    it('does not clear while the feet are still below the goal height in the air', () => {
        const s = noBullets(createSim(528));
        s.viewTop = s.goalY - 170;
        s.player.y = s.goalY + 50;
        s.player.vy = -560;
        s.player.onGround = false;
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.outcome).toBeNull();
    });

    it('does not clear at goalY + 0.4, on the ground or in the air', () => {
        for (const onGround of [true, false]) {
            const s = noBullets(createSim(528));
            s.viewTop = s.goalY - 170;
            s.player.y = s.goalY + 0.4;
            s.player.vy = 0;
            s.player.onGround = onGround;
            stepSim(s, 0, 0, 1 / 60, idle);
            expect(s.outcome).toBeNull();
        }
    });

    it('is a clear when a non-fatal hit comes with reaching the goal height in the air, and a hit when it is fatal', () => {
        for (const lives of [3, 1]) {
            const s = noBullets(createSim(528));
            s.lives = lives;
            s.viewTop = s.goalY - 170;
            s.player.y = s.goalY + 5;
            s.player.vy = -560;
            s.player.onGround = false;
            s.field.bullets.push(bulletOn(s));
            stepSim(s, 0, 0, 1 / 60, idle);
            if (lives === 3) {
                expect(s.outcome).toBe('clear');
                expect(s.lives).toBe(2);
                expect(s.field.bullets).toHaveLength(0);
            } else {
                expect(s.outcome).toBe('hit');
            }
        }
    });

    it('ends with left-behind when the head drops below the bottom edge', () => {
        const s = noBullets(createSim(528));
        s.player.y = 528 + PLAYER_H + 1; // head 1 px below the bottom edge, below the ground
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.outcome).toBe('left-behind');
    });

    it('ends with hit when a bullet touches the player on the last life', () => {
        const s = noBullets(createSim(528));
        s.lives = 1;
        s.field.bullets.push(bulletOn(s));
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.outcome).toBe('hit');
    });

    it('takes one life and removes a wobbling or speed-changing bullet that touches the player', () => {
        const kinds = [
            { wobble: { x0: 180, age: 0 } },
            { stop: { phase: 'to-stop' as const, left: 0 } },
        ];
        for (const kind of kinds) {
            const s = noBullets(createSim(528));
            s.field.bullets.push({ ...bulletOn(s), ...kind });
            stepSim(s, 0, 0, 1 / 60, idle);
            expect(s.lives).toBe(2);
            expect(s.field.bullets).toHaveLength(0);
            expect(s.outcome).toBeNull();
        }
    });

    it('does not move or age bullets, or count a stop down, while auto-paused', () => {
        const s = noBullets(createSim(528));
        s.field.bullets.push(
            { x: 100, y: 180, vx: 0, vy: 200, stop: { phase: 'stopped', left: 0.2 } },
            { x: 200, y: 50, vx: 0, vy: 200, wobble: { x0: 200, age: 0.3 } },
        );
        const pause = createPause();
        pause.trigger();
        const dt = pause.frame(16);
        expect(dt).toBe(0);
        const before = JSON.stringify(s.field.bullets);
        stepSim(s, 0, 0, dt, idle);
        expect(JSON.stringify(s.field.bullets)).toBe(before);
    });
});

describe('stepSim: fixed steps', () => {
    const apexFor = (dt: number): number => {
        const s = noBullets(createSim(528));
        stepSim(s, 0, 1, dt, idle);
        for (let t = dt; t < 1.2; t += dt) stepSim(s, 0, 0, dt, idle);
        return s.startY - s.highestFeetY;
    };

    it('reaches the same jump apex at 30, 60 and 120 fps frame times', () => {
        const apexes = [DT_MAX, 1 / 60, 1 / 120].map(apexFor); // 1/30, 1/60, 1/120 s frames
        expect(apexes[1]).toBe(apexes[0]);
        expect(apexes[2]).toBe(apexes[0]);
        expect(apexes[0]).toBeGreaterThanOrEqual(102);
        expect(apexes[0]).toBeLessThanOrEqual(102.5);
    });

    it('carries the time left over after a step to the next frame', () => {
        const half = FIXED_DT / 2;
        const one = noBullets(createSim(528));
        stepSim(one, 0, 0, FIXED_DT, idle);
        const two = noBullets(createSim(528));
        stepSim(two, 0, 0, half, idle);
        expect(two.viewTop).toBe(0); // no step yet
        expect(two.stepAcc).toBeCloseTo(half, 12);
        stepSim(two, 0, 0, half, idle);
        expect(two.stepAcc).toBeCloseTo(0, 12);
        expect(two.viewTop).toBeCloseTo(one.viewTop, 12);
        expect(two.player.y).toBeCloseTo(one.player.y, 12);
    });

    it('keeps an action from a frame with no step and applies it once on the next step', () => {
        const half = FIXED_DT / 2;
        const s = noBullets(createSim(528));
        stepSim(s, 0, 1, half, idle);
        expect(s.player.onGround).toBe(true);
        expect(s.player.vy).toBe(0);
        expect(s.pendingActions).toBe(1);
        stepSim(s, 0, 0, half, idle);
        expect(s.player.onGround).toBe(false);
        expect(s.player.vy).toBeLessThan(0);
        expect(s.pendingActions).toBe(0);

        // Four steps in one frame: the one press builds one platform and lands on it; a second
        // application of the same press would jump off it again (and leave the ground, rising).
        const once = noBullets(createSim(528));
        once.player.y = 200;
        once.player.onGround = false;
        once.player.vy = 0;
        once.player.lock = 0;
        stepSim(once, 0, 1, DT_MAX, idle);
        expect(once.platforms.filter((p) => p.kind === 'built')).toHaveLength(1);
        expect(once.player).toMatchObject({ y: 200, vy: 0, onGround: true });
    });

    it('keeps the 4-step limit for a DT_MAX frame when the carried remainder is at the edge of the tolerance', () => {
        const s = noBullets(createSim(528));
        // A frame time that leaves a remainder just under FIXED_DT (within the 1e-9 epsilon), then DT_MAX.
        const edge = FIXED_DT * (1 - 1e-9) - 2 * Number.EPSILON * FIXED_DT;
        stepSim(s, 0, 0, edge, idle);
        expect(s.stepAcc).toBe(edge); // no step yet: the remainder carries over
        stepSim(s, 0, 0, DT_MAX, idle);
        expect(s.viewTop).toBeCloseTo(-32 / 30, 10); // 4 steps, not 5
    });

    it('advances at most DT_MAX for a long frame cut to DT_MAX, and keeps no leftover', () => {
        const pause = createPause(); // the game's frame clock: it cuts a long frame to DT_MAX
        const s = noBullets(createSim(528));
        const dt = pause.frame(5000);
        expect(dt).toBeCloseTo(DT_MAX, 12);
        stepSim(s, 0, 0, dt, idle);
        expect(s.viewTop).toBeCloseTo(-32 / 30, 10); // 32 px/s over DT_MAX, not 5 s
        expect(s.stepAcc).toBeLessThan(FIXED_DT);
        expect(s.stepAcc).toBeCloseTo(0, 12);
        const settled = s.viewTop;
        stepSim(s, 0, 0, 0, idle);
        expect(s.viewTop).toBe(settled);
    });

    it('does nothing on a zero-dt frame and does not advance past DT_MAX after a pause', () => {
        const pause = createPause();
        const s = noBullets(createSim(528));
        stepSim(s, 0, 0, 0, idle);
        expect(s.viewTop).toBe(0);
        expect(s.player.y).toBe(s.startY);

        pause.trigger();
        const pausedDt = pause.frame(5000);
        expect(pausedDt).toBe(0);
        stepSim(s, 0, 0, pausedDt, idle);
        expect(s.viewTop).toBe(0);

        expect(pause.acceptKeyDown(32, false)).toBe(false); // a fresh Space resumes (not an action)
        const resumedDt = pause.frame(5000);
        expect(resumedDt).toBeCloseTo(DT_MAX, 12);
        stepSim(s, 0, 0, resumedDt, idle);
        expect(s.viewTop).toBeCloseTo(-32 / 30, 10);
    });
});

describe('end conditions', () => {
    it('is left behind only when the head is strictly below the bottom edge (head = 528 is still fine)', () => {
        const p = { x: 180, y: 528 + PLAYER_H, vy: 0, onGround: false, lock: 0 };
        expect(isLeftBehind(p, 528)).toBe(false);
        expect(isLeftBehind({ ...p, y: p.y + 0.01 }, 528)).toBe(true);
    });

    it('clears once the feet are at or above goalY, on the ground or in the air', () => {
        const base = { x: 180, y: -1736, vy: 0, onGround: false, lock: 0 };
        expect(isCleared(base, -1736)).toBe(true);
        expect(isCleared({ ...base, y: -1736.5 }, -1736)).toBe(true);
        expect(isCleared({ ...base, onGround: true }, -1736)).toBe(true);
    });

    it('does not clear at goalY + 0.4, on the ground or in the air', () => {
        const base = { x: 180, y: -1735.6, vy: 0, onGround: true, lock: 0 };
        expect(isCleared(base, -1736)).toBe(false);
        expect(isCleared({ ...base, onGround: false }, -1736)).toBe(false);
        expect(isCleared({ ...base, y: -1735.99 }, -1736)).toBe(false);
    });

    it('prefers a fatal hit over clear in the same frame', () => {
        const s = createSim(528);
        s.player.y = s.goalY;
        s.player.onGround = false;
        expect(judge(s)).toBe('clear');
        expect(judge(s, true)).toBe('hit');
    });

    it('prefers a fatal hit over left-behind in the same frame', () => {
        const s = createSim(528);
        s.player.y = 528 + PLAYER_H + 5;
        expect(judge(s)).toBe('left-behind');
        expect(judge(s, true)).toBe('hit');
    });

    it('prefers left-behind over clear in the same frame', () => {
        const s = createSim(528);
        s.player.y = s.goalY;
        s.player.onGround = false;
        s.viewTop = s.goalY - 600; // the head is far below the bottom edge of the view
        expect(judge(s)).toBe('left-behind');
    });

    it('is still playing with nothing going on', () => {
        expect(judge(createSim(528))).toBeNull();
    });
});

describe('invariants over random play (seeded)', () => {
    /** A small deterministic generator (mulberry32). */
    const mulberry = (seed: number) => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    it('keeps the player on screen and in bounds and the platforms at 2, and random play reaches both failures', () => {
        const ends: Record<Outcome, number> = { clear: 0, hit: 0, 'left-behind': 0 };
        for (let seed = 1; seed <= 60; seed++) {
            const rng = mulberry(seed);
            const s = createSim(528);
            let dir = 0;
            let prevTop = s.viewTop;
            for (let frame = 0; frame < 6000 && !s.outcome; frame++) {
                if (frame % 20 === 0) dir = Math.floor(rng() * 3) - 1;
                stepSim(s, dir, rng() < 0.08 ? 1 : 0, 1 / 60, rng);
                const built = s.platforms.filter((p) => p.kind === 'built').length;
                if (built > 2) expect.fail(`seed ${seed} frame ${frame}: ${built} built platforms`);
                if (s.player.x < 10 || s.player.x > 350) expect.fail(`seed ${seed} frame ${frame}: x ${s.player.x}`);
                if (s.player.y - PLAYER_H < s.viewTop - 1e-9) expect.fail(`seed ${seed} frame ${frame}: above the top`);
                if (s.viewTop > prevTop) expect.fail(`seed ${seed} frame ${frame}: the view scrolled down`);
                prevTop = s.viewTop;
            }
            if (s.outcome) ends[s.outcome]++;
        }
        // the random play must have exercised both ways to fail, otherwise the loop proved little
        expect(ends.hit).toBeGreaterThan(0);
        expect(ends['left-behind']).toBeGreaterThan(0);
    });
});
