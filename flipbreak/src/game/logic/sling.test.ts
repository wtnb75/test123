// The slingshots (docs/spec.md "台の幾何" / "面" / "ルール").
import { describe, expect, it } from 'vitest';
import {
    BALL_R,
    FIELD_W,
    H,
    PHYSICS_DT,
    SCORE_BLOCK,
    SLING_MIN_OUT,
    SLING_SCORE,
    STAGE_COUNT,
} from '../params';
import {
    WALLS,
    ballSpeed,
    collideSling,
    makeFlippers,
    stepWorld,
    type Ball,
    type World,
} from './physics';
import { GameSession } from './session';
import { loadBumpers, loadSlings, type Sling } from './stages';

const ball = (x: number, y: number, vx = 0, vy = 0): Ball => ({ x, y, vx, vy });
const emptyWorld = (b: Ball, slings: Sling[] = loadSlings(1)): World => ({
    ball: b,
    extras: [],
    flippers: makeFlippers(),
    bumpers: [],
    slings,
    blocks: [],
});

/** A ball just touching the inner face at fraction `t` from the face's first vertex. */
const atFace = (s: Sling, t: number, vn: number, vt: number): Ball => {
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const tx = (s.bx - s.ax) / len;
    const ty = (s.by - s.ay) / len;
    const d = BALL_R - 0.01;
    return ball(
        s.ax + (s.bx - s.ax) * t + s.nx * d,
        s.ay + (s.by - s.ay) * t + s.ny * d,
        s.nx * vn + tx * vt,
        s.ny * vn + ty * vt,
    );
};

const STAGE1_SLINGS = loadSlings(1);
const ALL_SLINGS = Array.from({ length: STAGE_COUNT }, (_, i) => loadSlings(i + 1)).flat();
const SIDES: Array<[string, number, 1 | -1]> = [
    ['left', 0, 1],
    ['right', 1, -1],
];

/** The table's slant wall (`WALLS`) on the side of x. */
const slantWall = (x: number) => WALLS[x <= FIELD_W / 2 ? 6 : 7];

/** y of that slant wall directly above or below x (from the wall's own endpoints, not copied numbers). */
const slantYAt = (x: number): number => {
    const [ax, ay, bx, by] = slantWall(x);
    return ay + ((by - ay) * (x - ax)) / (bx - ax);
};

/** Perpendicular distance from (x, y) up to the slant wall above it (negative below the wall). */
const clearanceAboveSlant = (x: number, y: number): number => {
    const [ax, ay, bx, by] = slantWall(x);
    const dx = bx - ax;
    return ((slantYAt(x) - y) * Math.abs(dx)) / Math.hypot(dx, by - ay);
};

/** Step an empty-handed table until the ball drains; returns the sling hits, or null when it never drained. */
const runUntilDrain = (w: World, seconds: number, left = false, right = false): number | null => {
    let hits = 0;
    for (let i = 0; i < 240 * seconds; i++) {
        const ev = stepWorld(w, left, right, PHYSICS_DT);
        hits += ev.slings;
        if (ev.drained) return hits;
    }
    return null;
};

const pointInTriangle = (px: number, py: number, s: Sling): boolean => {
    const s1 = (s.bx - s.ax) * (py - s.ay) - (s.by - s.ay) * (px - s.ax);
    const s2 = (s.cx - s.bx) * (py - s.by) - (s.cy - s.by) * (px - s.bx);
    const s3 = (s.ax - s.cx) * (py - s.cy) - (s.ay - s.cy) * (px - s.cx);
    const hasNeg = s1 < 0 || s2 < 0 || s3 < 0;
    const hasPos = s1 > 0 || s2 > 0 || s3 > 0;
    return !(hasNeg && hasPos);
};

describe('sling geometry', () => {
    it('keeps stage 1 at the original vertices', () => {
        const [l, r] = STAGE1_SLINGS;
        expect([l.ax, l.ay, l.bx, l.by, l.cx, l.cy]).toEqual([38, 445, 74, 515, 38, 494]);
        expect([r.ax, r.ay, r.bx, r.by, r.cx, r.cy]).toEqual([292, 445, 256, 515, 292, 494]);
    });

    it('mirrors stage 1’s right sling from its left one about the middle of the table', () => {
        const [l, r] = STAGE1_SLINGS;
        expect([r.ax, r.bx, r.cx]).toEqual([FIELD_W - l.ax, FIELD_W - l.bx, FIELD_W - l.cx]);
        expect([r.ay, r.by, r.cy]).toEqual([l.ay, l.by, l.cy]);
    });

    it('gives every stage two slings whose unit normal points away from the third vertex', () => {
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            const slings = loadSlings(stage);
            expect(slings).toHaveLength(2);
            for (const s of slings) {
                expect(Math.hypot(s.bx - s.ax, s.by - s.ay)).toBeGreaterThan(BALL_R);
                expect(Math.hypot(s.nx, s.ny)).toBeCloseTo(1, 9);
                expect(s.nx * (s.cx - s.ax) + s.ny * (s.cy - s.ay)).toBeLessThan(0);
            }
        }
    });

    it('leaves more than a ball of room between every sling and the slant and the side walls', () => {
        for (const sl of ALL_SLINGS) {
            for (const [x, y] of [
                [sl.ax, sl.ay],
                [sl.bx, sl.by],
                [sl.cx, sl.cy],
            ]) {
                expect(Math.min(x, FIELD_W - x)).toBeGreaterThan(2 * BALL_R + 6);
                expect(clearanceAboveSlant(x, y)).toBeGreaterThan(2 * BALL_R + 6);
            }
        }
    });
});

describe.each(SIDES)('the stage 1 %s sling kick', (_name, i, s) => {
    const sling = STAGE1_SLINGS[i];

    it.each([
        ['a ball barely moving into the face', -1, 0],
        ['a slow ball', -100, 0],
        ['a ball rolling down the face', -10, 300],
        ['a ball grazing it on the way up fast', -10, -900],
        ['a ball sliding down it fast', -10, 900],
    ])('sends %s toward the middle at SLING_MIN_OUT at least', (_case, vn, vt) => {
        const b = atFace(sling, 0.5, vn, vt);
        expect(collideSling(b, sling)).toBe(true);
        expect(ballSpeed(b)).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
        expect(b.vx * s).toBeGreaterThan(0);
        expect(b.vx * sling.nx + b.vy * sling.ny).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
    });

    it('keeps a fast ball fast (900 px/s straight into the face leaves at 900)', () => {
        const b = atFace(sling, 0.5, -900, 0);
        collideSling(b, sling);
        expect(ballSpeed(b)).toBeCloseTo(900, 6);
    });

    it('does not kick a ball that is already leaving the face', () => {
        const b = atFace(sling, 0.5, 50, 0);
        expect(collideSling(b, sling)).toBe(false);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(50, 6);
    });

    /** The velocity along the face, from the first endpoint toward the second. */
    const alongFace = (b: Ball): number =>
        (b.vx * (sling.bx - sling.ax) + b.vy * (sling.by - sling.ay)) /
        Math.hypot(sling.bx - sling.ax, sling.by - sling.ay);

    it.each([
        ['keeps the speed along the face, along it', -600, 200, 200],
        ['keeps the speed along the face, against it', -600, -200, -200],
        ['cuts the speed along the face to the normal one', -10, 900, SLING_MIN_OUT],
        ['cuts the speed against the face to the normal one', -10, -900, -SLING_MIN_OUT],
    ])('%s', (_case, vn, vt, expected) => {
        const b = atFace(sling, 0.5, vn, vt);
        collideSling(b, sling);
        expect(alongFace(b)).toBeCloseTo(expected, 6);
    });

    it.each([
        ['top', -0.001],
        ['inner', 1.001],
    ])('does not kick a ball touching the %s end of the face', (_end, t) => {
        const b = atFace(sling, t, -200, 0);
        const before = { ...b };
        expect(collideSling(b, sling)).toBe(false);
        expect(b).not.toEqual(before); // it did touch: the end is a plain wall
        expect(ballSpeed(b)).toBeLessThanOrEqual(200);
    });

    it('scores two balls hitting it in one frame twice, and lists it once', () => {
        const session = new GameSession();
        session.world.bumpers = [];
        session.world.ball = atFace(sling, 0.3, -200, 0);
        session.world.extras.push(atFace(sling, 0.7, -200, 0));
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(2 * SLING_SCORE);
        expect(ev.hitSlings).toEqual([i]);
    });

    it('is a plain wall on the outer side: a ball from the side wall bounces back without a kick', () => {
        const b = ball(sling.ax - s * (BALL_R - 1), (sling.ay + sling.cy) / 2, s * 100, 0);
        expect(collideSling(b, sling)).toBe(false);
        expect(b.vx * s).toBeLessThan(0);
        expect(ballSpeed(b)).toBeLessThan(100);
    });

    it('is a plain wall underneath: a rising ball is turned down without a kick', () => {
        const x = (sling.cx + sling.bx) / 2;
        const y = (sling.cy + sling.by) / 2 + BALL_R - 1;
        const b = ball(x, y, 0, -100);
        expect(collideSling(b, sling)).toBe(false);
        expect(b.vy).toBeGreaterThan(-100);
    });

    it('leaves a ball that is away from the sling alone', () => {
        const b = ball(165, 480, 10, 20);
        expect(collideSling(b, sling)).toBe(false);
        expect(b).toEqual(ball(165, 480, 10, 20));
    });

    it('is counted by stepWorld and told to the sink by index, without ending the ball chain', () => {
        const w = emptyWorld({ ...atFace(sling, 0.5, -200, 0), chain: 3 });
        const hit: number[] = [];
        const ev = stepWorld(w, false, false, PHYSICS_DT, {
            block: () => undefined,
            bumper: () => undefined,
            sling: (k) => hit.push(k),
        });
        expect(ev.slings).toBe(1);
        expect(hit).toEqual([i]);
        expect(w.ball.chain).toBe(3);
    });

    it('scores SLING_SCORE per hit with no multiplier, and the chain goes on to the next block', () => {
        const session = new GameSession();
        const w = session.world;
        w.bumpers = [];
        w.ball = { ...atFace(sling, 0.5, -200, 0), chain: 3 };
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(SLING_SCORE);
        expect(ev.hitSlings).toEqual([i]);
        expect(w.ball.chain).toBe(3);

        // The next block this ball breaks is the 4th in a row.
        Object.assign(w.ball, { x: 57, y: 69, vx: 0, vy: 0 });
        w.blocks.length = 3;
        w.blocks[1].alive = false;
        session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(SLING_SCORE + 4 * SCORE_BLOCK);
    });

    it('empties hitSlings on the next frame', () => {
        const session = new GameSession();
        session.world.ball = atFace(sling, 0.5, -200, 0);
        session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(ev.hitSlings).toEqual([]);
    });
});

describe('every sling on every stage', () => {
    it('kicks a ball into its face normal at SLING_MIN_OUT at least', () => {
        for (const sling of ALL_SLINGS) {
            const b = atFace(sling, 0.5, -200, 0);
            expect(collideSling(b, sling)).toBe(true);
            expect(ballSpeed(b)).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
            expect(b.vx * sling.nx + b.vy * sling.ny).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
        }
    });
});

describe('both slings in one frame', () => {
    it('lists them in ascending order, even when the right one kicks first', () => {
        const session = new GameSession();
        session.world.bumpers = [];
        session.world.ball = atFace(STAGE1_SLINGS[1], 0.5, -200, 0);
        session.world.extras.push(atFace(STAGE1_SLINGS[0], 0.5, -200, 0));
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(ev.hitSlings).toEqual([0, 1]);
        expect(session.score).toBe(2 * SLING_SCORE);
    });
});

describe('balls around the slings (no stall, no endless rally)', () => {
    it('drains every ball dropped around a stage’s slings within 20 s', () => {
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            const slings = loadSlings(stage);
            const stuck: string[] = [];
            let total = 0;
            for (const sl of slings) {
                const xs = [sl.ax, sl.bx, sl.cx];
                const ys = [sl.ay, sl.by, sl.cy];
                const minX = Math.max(8, Math.min(...xs) - 24);
                const maxX = Math.min(FIELD_W - 8, Math.max(...xs) + 24);
                const minY = Math.max(16, Math.min(...ys) - 24);
                const maxY = Math.min(H - 10, Math.max(...ys) + 24);
                for (let x = Math.ceil(minX / 8) * 8; x <= maxX; x += 8) {
                    for (let y = Math.ceil(minY / 8) * 8; y <= maxY; y += 8) {
                        // Skip starts below the slants: they are outside the table.
                        if (y > slantYAt(x) - BALL_R) continue;
                        if (pointInTriangle(x, y, sl)) continue;
                        for (const vx of [-60, 0, 60]) {
                            total += 1;
                            if (runUntilDrain(emptyWorld(ball(x, y, vx, 0), slings), 20) === null) {
                                stuck.push(`stage ${stage} (${x}, ${y}) vx ${vx}`);
                            }
                        }
                    }
                }
            }
            expect(total).toBeGreaterThan(500);
            expect(stuck).toEqual([]);
        }
    });

    it('never keeps a ball going between slings (at most 8 hits in 30 s), on any stage', () => {
        const over: string[] = [];
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            const bumpers = loadBumpers(stage);
            const slings = loadSlings(stage);
            let most = 0;
            let worst = '';
            for (let x = 10; x <= 320; x += 10) {
                for (let vx = -300; vx <= 300; vx += 50) {
                    const w: World = {
                        ball: ball(x, 175, vx, 0),
                        extras: [],
                        flippers: makeFlippers(),
                        bumpers,
                        slings,
                        blocks: [],
                    };
                    let hits = 0;
                    for (let i = 0; i < 240 * 30; i++) {
                        const ev = stepWorld(w, false, false, PHYSICS_DT);
                        hits += ev.slings;
                        if (ev.drained) break;
                    }
                    if (hits > most) {
                        most = hits;
                        worst = `x ${x}, vx ${vx}`;
                    }
                }
            }
            if (most > 8) over.push(`stage ${stage}: ${most} hits (${worst})`);
        }
        expect(over).toEqual([]);
    });

    it('lets a ball held next to a sling by raised flippers drain once they drop', () => {
        for (let x = 60; x <= 120; x += 4) {
            const w = emptyWorld(ball(x, 505, 0, 0));
            // Hold both flippers up, then let go: the ball must come out.
            for (let i = 0; i < 240 * 5; i++) stepWorld(w, true, true, PHYSICS_DT);
            expect(runUntilDrain(w, 15)).not.toBeNull();
        }
    });
});
