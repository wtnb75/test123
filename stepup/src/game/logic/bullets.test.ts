import { describe, expect, it } from 'vitest';
import {
    HOMING_TURN_RATE,
    HOMING_TURN_SEC,
    PLAYER_H,
    SCREEN_WIDTH,
    STAGES,
    STOP_FROM_TOP,
    STOP_SPEED_MULT,
    STOP_TIME,
    WARN_HOMING_R,
    WARN_Y,
    WOBBLE_AMPLITUDE,
    WOBBLE_PERIOD,
} from '../params';
import {
    bulletHitsPlayer,
    createBulletField,
    createWarn,
    homingDiamond,
    stepBullets,
    warnTilt,
    warnTriangle,
    type Bullet,
    type BulletField,
} from './bullets';
import type { Player } from './physics';

/** An rng that returns the given values in order (then 0). */
const seq = (...values: number[]) => {
    let i = 0;
    return () => values[i++] ?? 0;
};
/** An rng like `seq` that also counts its calls. */
const counted = (...values: number[]) => {
    let calls = 0;
    const rng = () => {
        calls++;
        return values[calls - 1] ?? 0;
    };
    return { rng, calls: () => calls };
};
const idle = () => 0;
/** x draw that gives exactly `x` from the [14, 346] range. */
const xDraw = (x: number) => (x - 14) / (SCREEN_WIDTH - 28);
const bullet = (over: Partial<Bullet> = {}): Bullet => ({ x: 100, y: 0, vx: 0, vy: 200, ...over });
const field = (over: Partial<BulletField> = {}): BulletField => ({ ...createBulletField(), spawnTimer: 99, ...over });
const standing = (x: number, y: number): Player => ({ x, y, vy: 0, onGround: true, lock: 0 });

describe('createWarn', () => {
    it('draws x, kind and direction in that order; a diagonal at m = 8 flies left for 0.4', () => {
        const w = createWarn(8, seq(0, 0.249, 0.4));
        expect(w).toEqual({ x: 14, vx: -110, vy: 206.4, t: 0.8 });
    });

    it('draws a vertical bullet when kind is at the chance (0.25 at 8 m)', () => {
        expect(createWarn(8, seq(0.5, 0.25, 0.9)).vx).toBe(0);
    });

    it('keeps x inside [14, 346] for the extreme random values', () => {
        expect(createWarn(0, seq(0, 0, 0)).x).toBe(14);
        const high = createWarn(0, seq(0.9999999, 0, 0)).x;
        expect(high).toBeLessThanOrEqual(346);
        expect(high).toBeGreaterThan(345.9);
    });

    it('fixes the speed by the height now', () => {
        expect(createWarn(100, seq(0, 0.99, 0)).vy).toBeCloseTo(280, 10);
    });

    it('never makes a homing warning at 141 m or below, even when every rng value is 0', () => {
        expect(createWarn(0, seq(0, 0, 0, 0)).homing).toBeUndefined();
        expect(createWarn(141, seq(0, 0, 0, 0)).homing).toBeUndefined();
        let calls = 0;
        const counting = () => {
            calls++;
            return 0;
        };
        createWarn(141, counting);
        expect(calls).toBe(3); // x, kind, sign only: no homing roll at or below 141 m
    });

    it('rolls for homing above 141 m with HOMING_CHANCE 0.1 (0.099 homing, 0.1 straight)', () => {
        expect(createWarn(141.01, seq(0, 0, 0, 0.099)).homing).toBe(true);
        expect(createWarn(141.01, seq(0, 0, 0, 0.1)).homing).toBeUndefined();
        expect(createWarn(200, seq(0, 0, 0, 0)).homing).toBe(true);
    });

    it('uses each stage height for the 141 m threshold (stages 2 and 3 too)', () => {
        expect(createWarn(141, seq(0, 0, 0, 0), STAGES[1]).homing).toBeUndefined();
        expect(createWarn(141, seq(0, 0, 0, 0), STAGES[2]).homing).toBeUndefined();
        expect(createWarn(141.01, seq(0, 0, 0, 0), STAGES[1]).homing).toBe(true);
        expect(createWarn(141.01, seq(0, 0, 0, 0), STAGES[2]).homing).toBe(true);
    });
});

describe('createWarn: wobbling and speed-changing bullets (docs/spec/bullet-motion.md)', () => {
    const straight = (motion: number) => seq(0.5, 0.99, 0.5, motion);

    it('never makes either kind on stage 1 and keeps the 3 (or 4 above 141 m) draws', () => {
        const low = counted(0, 0, 0);
        const w1 = createWarn(8, low.rng);
        expect(low.calls()).toBe(3);
        expect(w1.wobble).toBeUndefined();
        expect(w1.stop).toBeUndefined();
        const high = counted(0, 0, 0, 0);
        const w2 = createWarn(141.01, high.rng);
        expect(high.calls()).toBe(4);
        expect(w2.wobble).toBeUndefined();
        expect(w2.stop).toBeUndefined();
    });

    it('on stage 2 replaces a straight warning with a wobbling one at r < 0.20 and not at 0.20', () => {
        const hit = createWarn(8, straight(0.199), STAGES[1]);
        expect(hit).toMatchObject({ x: 180, vx: 0, wobble: true });
        expect(hit.stop).toBeUndefined();
        const miss = createWarn(8, straight(0.2), STAGES[1]);
        expect(miss.wobble).toBeUndefined();
        expect(miss.stop).toBeUndefined();
    });

    it('only wobbles at x with room for WOBBLE_AMPLITUDE on both sides (inclusive at 30 and 330)', () => {
        const at30 = createWarn(8, seq(xDraw(WOBBLE_AMPLITUDE), 0.99, 0.5, 0.199), STAGES[1]);
        expect(at30.wobble).toBe(true);
        const at330 = createWarn(8, seq(xDraw(SCREEN_WIDTH - WOBBLE_AMPLITUDE), 0.99, 0.5, 0.199), STAGES[1]);
        expect(at330.wobble).toBe(true);
        const outsideLow = createWarn(8, seq(0, 0.99, 0.5, 0.199), STAGES[1]); // x = 14
        expect(outsideLow.wobble).toBeUndefined();
        expect(outsideLow.stop).toBeUndefined();
        const justInsideLow = createWarn(8, seq(xDraw(29.99), 0.99, 0.5, 0.199), STAGES[1]);
        expect(justInsideLow.wobble).toBeUndefined();
        const outsideHigh = createWarn(8, seq(xDraw(330.01), 0.99, 0.5, 0.199), STAGES[1]);
        expect(outsideHigh.wobble).toBeUndefined();
    });

    it('does not draw the motion value for a diagonal warning on stage 2 or 3', () => {
        const two = counted(0.5, 0.1, 0.4);
        const w2 = createWarn(8, two.rng, STAGES[1]);
        expect(w2.vx).toBe(-110);
        expect(w2.wobble).toBeUndefined();
        expect(two.calls()).toBe(3);
        const three = counted(0.5, 0.1, 0.4);
        const w3 = createWarn(8, three.rng, STAGES[2]);
        expect(w3.vx).toBe(-110);
        expect(w3.wobble).toBeUndefined();
        expect(w3.stop).toBeUndefined();
        expect(three.calls()).toBe(3);
    });

    it('does not draw the motion value for a homing warning above 141 m on stages 2 and 3', () => {
        const two = counted(0.5, 0.99, 0.5, 0.05);
        const w2 = createWarn(141.01, two.rng, STAGES[1]);
        expect(w2.homing).toBe(true);
        expect(w2.wobble).toBeUndefined();
        expect(two.calls()).toBe(4);
        const three = counted(0.5, 0.99, 0.5, 0.05);
        const w3 = createWarn(141.01, three.rng, STAGES[2]);
        expect(w3.homing).toBe(true);
        expect(w3.wobble).toBeUndefined();
        expect(w3.stop).toBeUndefined();
        expect(three.calls()).toBe(4);
    });

    it('on stage 3 picks wobble below 0.20, speed change from 0.20 to below 0.35, straight at 0.35', () => {
        const wobble = createWarn(8, straight(0.199), STAGES[2]);
        expect(wobble).toMatchObject({ wobble: true });
        expect(wobble.stop).toBeUndefined();
        const stopLow = createWarn(8, straight(0.2), STAGES[2]);
        expect(stopLow.stop).toBe(true);
        expect(stopLow.wobble).toBeUndefined();
        const stopHigh = createWarn(8, straight(0.349), STAGES[2]);
        expect(stopHigh.stop).toBe(true);
        const straightAt = createWarn(8, straight(0.35), STAGES[2]);
        expect(straightAt.wobble).toBeUndefined();
        expect(straightAt.stop).toBeUndefined();
    });

    it('on stage 3 falls back to a straight bullet (not a speed change) when a wobble is out of range', () => {
        const w = createWarn(8, seq(0, 0.99, 0.5, 0.199), STAGES[2]);
        expect(w.wobble).toBeUndefined();
        expect(w.stop).toBeUndefined();
    });

    it('keeps the draw order on stages 2 and 3: 3 draws, +1 homing above 141 m, +1 motion for straight non-homing', () => {
        const two = counted(0.5, 0.99, 0.5, 0.199);
        const w2 = createWarn(141, two.rng, STAGES[1]);
        expect(w2.wobble).toBe(true);
        expect(two.calls()).toBe(4);
        const three = counted(0.5, 0.99, 0.5, 0.5, 0.2);
        const w3 = createWarn(141.01, three.rng, STAGES[2]);
        expect(w3.homing).toBeUndefined();
        expect(w3.stop).toBe(true);
        expect(three.calls()).toBe(5);
    });
});

describe('stepBullets: spawning', () => {
    it('shows the first warning after 1.0 s: not yet at 0.99 s, there by 1.01 s', () => {
        const f = createBulletField();
        stepBullets(f, 0.5, 0, 528, 0, idle);
        stepBullets(f, 0.49, 0, 528, 0, idle);
        expect(f.warns).toHaveLength(0);
        stepBullets(f, 0.02, 0, 528, 0, idle);
        expect(f.warns).toHaveLength(1);
    });

    it('shows the first warning exactly when 1.0 s has run out (0.5 s + 0.5 s)', () => {
        const f = createBulletField();
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.warns).toHaveLength(0);
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.warns).toHaveLength(1);
    });

    it('resets the timer to spawnInterval(m) without carrying the remainder, and does not tick the new warning', () => {
        const f = field({ spawnTimer: 0.1 });
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.spawnTimer).toBe(1.2);
        expect(f.warns).toHaveLength(1);
        expect(f.warns[0].t).toBe(0.8);
    });

    it('spawns 2 warnings from 90 m, drawing x, kind, direction for each in turn', () => {
        const f = field({ spawnTimer: 0 });
        stepBullets(f, 0.01, 0, 528, 90, seq(0, 0, 0, 1 - 1e-9, 0.99, 0.9));
        expect(f.warns).toHaveLength(2);
        expect(f.warns[0]).toMatchObject({ x: 14, vx: -110 });
        expect(f.warns[1].x).toBeGreaterThan(345.9);
        expect(f.warns[1].vx).toBe(0);
    });

    it('spawns 1 warning below 90 m', () => {
        const f = field({ spawnTimer: 0 });
        stepBullets(f, 0.01, 0, 528, 89.99, idle);
        expect(f.warns).toHaveLength(1);
    });
});

describe('stepBullets: warnings become bullets', () => {
    it('turns a warning into a bullet after WARN_TIME, at the top edge, not moved that frame', () => {
        const f = field();
        f.warns.push({ x: 120, vx: 110, vy: 206.4, t: 0.8 });
        stepBullets(f, 0.4, -50, 528, 0, idle);
        expect(f.bullets).toHaveLength(0);
        stepBullets(f, 0.4, -50, 528, 0, idle);
        expect(f.warns).toHaveLength(0);
        expect(f.bullets).toEqual([{ x: 120, y: -57, vx: 110, vy: 206.4 }]);
    });

    it('keeps the speed fixed at warning time even when the height changed since', () => {
        const f = field();
        f.warns.push({ x: 120, vx: 0, vy: 200, t: 0.1 });
        stepBullets(f, 0.1, 0, 528, 200, idle);
        expect(f.bullets[0].vy).toBe(200);
    });

    it('moves a bullet by its speed', () => {
        const f = field();
        f.bullets.push(bullet({ x: 100, y: 0, vx: 110, vy: 200 }));
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.bullets[0]).toMatchObject({ x: 155, y: 100 });
    });

    it('starts a homing bullet with HOMING_TURN_SEC, still unmoved on the frame it appears', () => {
        const f = field();
        f.warns.push({ x: 120, vx: 0, vy: 200, t: 0.1, homing: true });
        stepBullets(f, 0.1, -50, 528, 0, idle);
        expect(f.bullets).toEqual([{ x: 120, y: -57, vx: 0, vy: 200, homingLeft: HOMING_TURN_SEC }]);
    });
});

describe('stepBullets: wobbling bullets (docs/spec/bullet-motion.md)', () => {
    const wobbling = (over: Partial<Bullet> = {}): Bullet => ({
        x: 180,
        y: 0,
        vx: 0,
        vy: 200,
        wobble: { x0: 180, age: 0 },
        ...over,
    });

    it('starts a wobbling bullet from its warning with age 0, unmoved on the frame it appears', () => {
        const f = field();
        f.warns.push({ x: 120, vx: 0, vy: 200, t: 0.1, wobble: true });
        stepBullets(f, 0.1, -50, 528, 0, idle);
        expect(f.bullets).toEqual([{ x: 120, y: -57, vx: 0, vy: 200, wobble: { x0: 120, age: 0 } }]);
    });

    it('swings around the spawn x by WOBBLE_AMPLITUDE with period WOBBLE_PERIOD and falls straight down', () => {
        expect(WOBBLE_AMPLITUDE).toBe(30);
        expect(WOBBLE_PERIOD).toBe(1.2);
        const f = field({ bullets: [wobbling()] });
        const expected = [
            [210, 60],
            [180, 120],
            [150, 180],
            [180, 240],
        ];
        for (const [x, y] of expected) {
            stepBullets(f, 0.3, 0, 528, 0, idle);
            const b = f.bullets[0];
            expect(b.x).toBeCloseTo(x, 8);
            expect(b.y).toBeCloseTo(y, 8);
            expect(b.vx).toBe(0);
        }
        expect(f.bullets[0].wobble!.age).toBeCloseTo(1.2, 8);
    });

    it('never leaves the screen: x stays within x0 +- 30 at the edges and inside [0, 360] throughout', () => {
        for (const x0 of [30, 180, 330]) {
            const f = field({ bullets: [wobbling({ x: x0, wobble: { x0, age: 0 } })] });
            let lo = Infinity;
            let hi = -Infinity;
            for (let i = 0; i < 120; i++) {
                stepBullets(f, 0.01, 0, 528, 0, idle);
                const b = f.bullets[0];
                lo = Math.min(lo, b.x);
                hi = Math.max(hi, b.x);
                expect(b.x).toBeGreaterThanOrEqual(0);
                expect(b.x).toBeLessThanOrEqual(SCREEN_WIDTH);
            }
            expect(lo).toBeGreaterThanOrEqual(x0 - WOBBLE_AMPLITUDE - 1e-6);
            expect(hi).toBeLessThanOrEqual(x0 + WOBBLE_AMPLITUDE + 1e-6);
        }
    });

    it('does not move or age on a paused frame (dt = 0)', () => {
        const f = field({ bullets: [wobbling({ x: 210, y: 40, wobble: { x0: 180, age: 0.3 } })] });
        stepBullets(f, 0, 0, 528, 0, idle);
        const b = f.bullets[0];
        expect(b.x).toBeCloseTo(210, 8);
        expect(b.y).toBe(40);
        expect(b.wobble!.age).toBeCloseTo(0.3, 8);
    });
});

describe('stepBullets: speed-changing bullets (docs/spec/bullet-motion.md)', () => {
    const stopping = (over: Partial<Bullet> = {}): Bullet => ({
        x: 100,
        y: 0,
        vx: 0,
        vy: 200,
        stop: { phase: 'to-stop', left: 0 },
        ...over,
    });
    const stopY = 528 * STOP_FROM_TOP; // 184.8 at H = 528, viewTop = 0

    it('starts a speed-changing bullet from its warning, unmoved on the frame it appears', () => {
        const f = field();
        f.warns.push({ x: 120, vx: 0, vy: 200, t: 0.1, stop: true });
        stepBullets(f, 0.1, -50, 528, 0, idle);
        expect(f.bullets).toEqual([{ x: 120, y: -57, vx: 0, vy: 200, stop: { phase: 'to-stop', left: 0 } }]);
    });

    it('stops at 35% of the screen height for STOP_TIME, then falls at STOP_SPEED_MULT times the speed', () => {
        expect(STOP_FROM_TOP).toBe(0.35);
        expect(STOP_TIME).toBe(0.3);
        expect(STOP_SPEED_MULT).toBe(1.5);
        expect(stopY).toBeCloseTo(184.8, 10);
        const f = field({ bullets: [stopping()] });
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.bullets[0]).toMatchObject({ y: 100, vy: 200, stop: { phase: 'to-stop' } });
        stepBullets(f, 0.5, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY, 8);
        expect(f.bullets[0].vy).toBe(200);
        expect(f.bullets[0].stop).toEqual({ phase: 'stopped', left: STOP_TIME });
        stepBullets(f, 0.1, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY, 8);
        expect(f.bullets[0].stop!.left).toBeCloseTo(0.2, 10);
        stepBullets(f, 0.1, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY, 8);
        expect(f.bullets[0].stop!.left).toBeCloseTo(0.1, 10);
        stepBullets(f, 0.1, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY, 8);
        expect(f.bullets[0].stop).toEqual({ phase: 'boosted', left: 0 });
        expect(f.bullets[0].vy).toBeCloseTo(300, 10);
        stepBullets(f, 0.1, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY + 30, 8);
        expect(f.bullets[0].vy).toBeCloseTo(300, 10);
    });

    it('moves for the rest of the frame at the boosted speed when the stop ends mid-frame', () => {
        const f = field({
            bullets: [stopping({ y: stopY, stop: { phase: 'stopped', left: 0.1 } })],
        });
        stepBullets(f, 0.5, 0, 528, 0, idle);
        const b = f.bullets[0];
        expect(b.vy).toBeCloseTo(300, 10);
        expect(b.y).toBeCloseTo(stopY + 300 * 0.4, 8);
        expect(b.stop).toEqual({ phase: 'boosted', left: 0 });
    });

    it('measures the stop line from the current viewTop and keeps a bullet already below it in place', () => {
        const f = field({ bullets: [stopping()] });
        stepBullets(f, 0.5, -100, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY - 100, 8);
        expect(f.bullets[0].stop).toEqual({ phase: 'stopped', left: STOP_TIME });
        const g = field({ bullets: [stopping({ y: 200 })] });
        stepBullets(g, 0.1, 0, 528, 0, idle);
        expect(g.bullets[0].y).toBe(200);
        expect(g.bullets[0].stop).toEqual({ phase: 'stopped', left: STOP_TIME });
    });

    it('does not move or count the stop down on a paused frame (dt = 0)', () => {
        const f = field({
            bullets: [stopping({ y: stopY, stop: { phase: 'stopped', left: 0.1 } })],
        });
        stepBullets(f, 0, 0, 528, 0, idle);
        expect(f.bullets[0].y).toBeCloseTo(stopY, 8);
        expect(f.bullets[0].stop).toEqual({ phase: 'stopped', left: 0.1 });
    });
});

describe('stepBullets: new kinds and walls', () => {
    it('removes a wobbling bullet that touches a wall', () => {
        const f = field({
            bullets: [{ x: 100, y: 0, vx: 0, vy: 200, wobble: { x0: 100, age: 0 } }],
        });
        const walls = [{ x: 60, y: 80, w: 80, h: 20 }];
        stepBullets(f, 0.5, 0, 528, 0, idle, undefined, undefined, walls);
        expect(f.bullets).toHaveLength(0);
    });

    it('removes a stopped speed-changing bullet sitting in a wall', () => {
        const stopY = 528 * STOP_FROM_TOP;
        const f = field({
            bullets: [
                {
                    x: 100,
                    y: stopY,
                    vx: 0,
                    vy: 200,
                    stop: { phase: 'stopped', left: 0.1 },
                },
            ],
        });
        const walls = [{ x: 80, y: 180, w: 40, h: 20 }];
        stepBullets(f, 0.01, 0, 528, 0, idle, undefined, undefined, walls);
        expect(f.bullets).toHaveLength(0);
    });
});

describe('stepBullets: homing bullets turn toward the player for HOMING_TURN_SEC then go straight', () => {
    const at = (x: number, y: number) => ({ x, y });
    const homing = (over: Partial<Bullet> = {}) =>
        bullet({ x: 100, y: 0, vx: 0, vy: 200, homingLeft: HOMING_TURN_SEC, ...over });

    it('turns by at most HOMING_TURN_RATE x dt toward the player and keeps its speed', () => {
        const f = field({ bullets: [homing()] });
        stepBullets(f, 0.05, 0, 528, 0, idle, undefined, at(200, 400));
        const b = f.bullets[0];
        const turn = HOMING_TURN_RATE * 0.05;
        const wanted = Math.atan2(200 - 100, 400 - PLAYER_H / 2 - 0);
        expect(wanted).toBeGreaterThan(turn);
        expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(turn, 10);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(200, 10);
        expect(b.x).toBeCloseTo(100 + 200 * Math.sin(turn) * 0.05, 8);
        expect(b.y).toBeCloseTo(200 * Math.cos(turn) * 0.05, 8);
        expect(b.homingLeft).toBeCloseTo(HOMING_TURN_SEC - 0.05, 10);
    });

    it('turns exactly toward the player when within reach, to the right and to the left', () => {
        for (const dx of [10, -10]) {
            const f = field({ bullets: [homing()] });
            stepBullets(f, 0.1, 0, 528, 0, idle, undefined, at(100 + dx, 400));
            const b = f.bullets[0];
            expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(Math.atan2(dx, 400 - PLAYER_H / 2), 10);
            expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(200, 10);
        }
    });

    it('keeps the speed of a diagonal start while turning', () => {
        const f = field({ bullets: [homing({ vx: 110, vy: 200 })] });
        stepBullets(f, 0.5, 0, 528, 0, idle, undefined, at(0, 400));
        const b = f.bullets[0];
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(Math.hypot(110, 200), 10);
        expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(Math.atan2(-100, 400 - PLAYER_H / 2), 10);
        expect(b.vx).toBeLessThan(0); // turned left toward the player at x = 0
    });

    it('uses only the remaining turn time (clamped) and then goes straight, ignoring a moved player', () => {
        const f = field({ bullets: [homing({ homingLeft: 0.1 })] });
        stepBullets(f, 0.5, 0, 528, 0, idle, undefined, at(300, 400));
        const b = f.bullets[0];
        expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(HOMING_TURN_RATE * 0.1, 10);
        expect(b.homingLeft).toBe(0);
        const vx = b.vx;
        const vy = b.vy;
        const x = b.x;
        const y = b.y;
        stepBullets(f, 0.1, 0, 528, 0, idle, undefined, at(0, 400));
        expect(b.vx).toBe(vx);
        expect(b.vy).toBe(vy);
        expect(b.x).toBeCloseTo(x + vx * 0.1, 10);
        expect(b.y).toBeCloseTo(y + vy * 0.1, 10);
    });

    it('moves straight and counts the turn time down when no player is given', () => {
        const f = field({ bullets: [homing({ homingLeft: 0.2 })] });
        stepBullets(f, 0.1, 0, 528, 0, idle);
        expect(f.bullets[0]).toMatchObject({ x: 100, y: 20, vx: 0, vy: 200 });
        expect(f.bullets[0].homingLeft).toBeCloseTo(0.1, 10);
    });
});

describe('stepBullets: leaving the view', () => {
    const run = (b: Bullet) => {
        const f = field();
        f.bullets.push(b);
        stepBullets(f, 0, 100, 528, 0, idle);
        return f.bullets.length;
    };

    it('removes a bullet more than 20 px below the bottom edge, keeps one exactly 20 px below', () => {
        expect(run(bullet({ y: 100 + 528 + 20 }))).toBe(1);
        expect(run(bullet({ y: 100 + 528 + 20.01 }))).toBe(0);
    });

    it('removes a bullet more than 20 px outside the left or right edge', () => {
        expect(run(bullet({ x: -20 }))).toBe(1);
        expect(run(bullet({ x: -20.01 }))).toBe(0);
        expect(run(bullet({ x: 380 }))).toBe(1);
        expect(run(bullet({ x: 380.01 }))).toBe(0);
    });
});

describe('bulletHitsPlayer (circle r = 7 against a 20 x 28 box; touching counts)', () => {
    const p = standing(100, 200); // box x 90..110, y 172..200

    it('hits at a distance of exactly 7 from a side, misses at 7.01', () => {
        expect(bulletHitsPlayer(bullet({ x: 117, y: 190 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 117.01, y: 190 }), p)).toBe(false);
        expect(bulletHitsPlayer(bullet({ x: 100, y: 207 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 100, y: 207.01 }), p)).toBe(false);
        expect(bulletHitsPlayer(bullet({ x: 100, y: 165 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 82.99, y: 190 }), p)).toBe(false);
    });

    it('hits at exactly 7 from the left and top sides and misses just beyond', () => {
        expect(bulletHitsPlayer(bullet({ x: 83, y: 190 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 82.99, y: 190 }), p)).toBe(false);
        expect(bulletHitsPlayer(bullet({ x: 100, y: 165 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 100, y: 164.99 }), p)).toBe(false);
    });

    it('measures from the corner diagonally (dx 4, dy 5.74 -> 6.996 hits; dy 5.75 -> 7.005 misses)', () => {
        expect(bulletHitsPlayer(bullet({ x: 114, y: 172 - 5.74 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 114, y: 172 - 5.75 }), p)).toBe(false);
    });

    it('measures from the lower-left corner too', () => {
        expect(bulletHitsPlayer(bullet({ x: 86, y: 200 + 5.74 }), p)).toBe(true);
        expect(bulletHitsPlayer(bullet({ x: 86, y: 200 + 5.75 }), p)).toBe(false);
    });

    it('hits with the bullet centre inside the box', () => {
        expect(bulletHitsPlayer(bullet({ x: 100, y: 186 }), p)).toBe(true);
    });
});

describe('warn marks', () => {
    it('tilts by atan2(vx, vy): 0 for a vertical bullet, and less as the bullet gets faster', () => {
        expect(warnTilt({ vx: 0, vy: 200 })).toBe(0);
        expect(warnTilt({ vx: 110, vy: 200 })).toBeCloseTo(0.5028, 4); // 28.8 deg
        expect(warnTilt({ vx: 110, vy: 280 })).toBeCloseTo(0.3743, 4); // 21.4 deg
        expect(warnTilt({ vx: 110, vy: 360 })).toBeCloseTo(0.2965, 4); // 17.0 deg
        expect(warnTilt({ vx: -110, vy: 200 })).toBeCloseTo(-0.5028, 4);
    });

    it('draws a vertical triangle pointing down at WARN_Y', () => {
        const [a, b, c] = warnTriangle(100, 0);
        expect(a[0]).toBeCloseTo(91, 10);
        expect(a[1]).toBeCloseTo(35, 10);
        expect(b[0]).toBeCloseTo(109, 10);
        expect(b[1]).toBeCloseTo(35, 10);
        expect(c[0]).toBeCloseTo(100, 10);
        expect(c[1]).toBeCloseTo(55, 10);
    });

    it('tips the apex toward the flight direction and stays within 14 px of the centre', () => {
        const tilt = warnTilt({ vx: 110, vy: 200 });
        const pts = warnTriangle(100, tilt);
        expect(pts[2][0]).toBeGreaterThan(100); // pointing right-down
        const spread = Math.max(...pts.map((q) => Math.abs(q[0] - 100)));
        expect(spread).toBeGreaterThan(12.1);
        expect(spread).toBeLessThan(12.3);
        const left = warnTriangle(100, -tilt);
        expect(left[2][0]).toBeLessThan(100);
    });
});

describe('homingDiamond', () => {
    it('has four corners WARN_HOMING_R away from (x, WARN_Y): top, right, bottom, left', () => {
        expect(WARN_Y).toBe(44);
        expect(WARN_HOMING_R).toBe(9);
        expect(homingDiamond(100)).toEqual([
            [100, 35],
            [109, 44],
            [100, 53],
            [91, 44],
        ]);
    });
});
