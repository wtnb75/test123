// Items dropped by defeated enemies (docs/spec/items.md "テスト観点").
import { describe, expect, it } from 'vitest';
import {
    FIELD_LEFT,
    FIELD_RIGHT,
    ITEM_DROP_CHANCE,
    ITEM_FALL_SPEED,
    ITEM_LIFE_SHARE,
    ITEM_SIZE,
    ITEM_WIDE_DURATION,
    ITEM_WIDE_EXTRA,
    LIVES,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
} from '../params';
import { aimPath, createAimPath } from './aim';
import type { Enemy } from './formation';
import { paddleWidth, rollItemDrop, stepItems, tickWide, type Item } from './items';
import { clampPaddle, nextPaddleX } from './paddle';
import { catchBall, hitsPaddle, paddleBounce, type Ball } from './physics';
import { createRun, startWave, stepRun, type Run } from './run';
import { createDemoState, demoBot, stepDemo } from './titleDemo';

const H = 800; // paddle at y = 700, danger line at 620
const AWAY = -1000; // a paddle x no ball or item can reach
const half = () => 0.5;

const quietRun = (rng: () => number = half): Run => {
    const run = createRun(H, rng);
    run.fireTimer = 1e9;
    return run;
};

/** A seeded-by-hand rng: returns the values in order, throws when asked for more than given. */
const scripted = (...values: number[]) => {
    const queue = [...values];
    let calls = 0;
    const rng = () => {
        calls += 1;
        const v = queue.shift();
        if (v === undefined) throw new Error('unexpected rng draw');
        return v;
    };
    return { rng, calls: () => calls, left: () => queue.length };
};

const addBall = (run: Run, over: Partial<Ball>): Ball => {
    const b: Ball = { id: run.nextId++, x: 270, y: 500, vx: 0, vy: 0, owner: 'enemy', tier: 1, ...over };
    run.balls.push(b);
    return b;
};

const addItem = (run: Run, over: Partial<Item> = {}): Item => {
    const it: Item = { id: run.nextId++, x: 270, y: 400, kind: 'wide', ...over };
    run.items.push(it);
    return it;
};

/** Own ball overlapping enemy e from below (as in run.test.ts). */
const killerOf = (run: Run, e: Enemy, tier = 1): Ball =>
    addBall(run, { x: e.rect.x, y: e.rect.y + 22, vy: -100, owner: 'mine', tier });

/** Bottom-row enemy of column 0 (nothing below it, so a ball under it touches only it). */
const bottomLeft = (run: Run): Enemy => run.formation.enemies[12];

describe('rollItemDrop (one draw to drop, a second for the kind)', () => {
    it('drops below ITEM_DROP_CHANCE and draws no second value at or above it', () => {
        expect(ITEM_DROP_CHANCE).toBe(0.1);
        expect(rollItemDrop(scripted(0.09, 0.5).rng)).toBeDefined();
        const no = scripted(0.1);
        expect(rollItemDrop(no.rng)).toBeUndefined();
        expect(no.calls()).toBe(1);
        expect(no.left()).toBe(0);
        expect(rollItemDrop(scripted(0.5).rng)).toBeUndefined();
        expect(rollItemDrop(scripted(0.99).rng)).toBeUndefined();
    });

    it('picks life on the second draw below ITEM_LIFE_SHARE and wide at or above it', () => {
        expect(ITEM_LIFE_SHARE).toBe(0.5);
        expect(rollItemDrop(scripted(0, 0).rng)).toBe('life');
        expect(rollItemDrop(scripted(0, 0.4999).rng)).toBe('life');
        expect(rollItemDrop(scripted(0, 0.5).rng)).toBe('wide');
        expect(rollItemDrop(scripted(0, 0.999).rng)).toBe('wide');
        const d = scripted(0.09, 0.49);
        expect(rollItemDrop(d.rng)).toBe('life');
        expect(d.calls()).toBe(2);
        expect(rollItemDrop(scripted(0.0999, 0.5).rng)).toBe('wide');
    });
});

describe('paddleWidth / tickWide', () => {
    it('is PADDLE_WIDTH with no effect and PADDLE_WIDTH + ITEM_WIDE_EXTRA while the timer runs', () => {
        expect(ITEM_WIDE_EXTRA).toBe(60);
        expect(paddleWidth(0)).toBe(PADDLE_WIDTH);
        expect(paddleWidth(0.01)).toBe(170);
        expect(paddleWidth(ITEM_WIDE_DURATION)).toBe(170);
    });

    it('counts the timer down by dt floor at 0, and does nothing at 0', () => {
        const run = quietRun();
        run.wideTimer = ITEM_WIDE_DURATION;
        tickWide(run, 0.5);
        expect(run.wideTimer).toBeCloseTo(7.5, 10);
        tickWide(run, 20);
        expect(run.wideTimer).toBe(0);
        tickWide(run, 1);
        expect(run.wideTimer).toBe(0);
    });
});

describe('stepItems', () => {
    it('falls straight down at ITEM_FALL_SPEED, ignoring x and walls', () => {
        const run = quietRun();
        const it = addItem(run, { x: 4, y: 300 });
        stepItems(run, 0.05, AWAY);
        expect(it.x).toBe(4);
        expect(it.y).toBeCloseTo(300 + ITEM_FALL_SPEED * 0.05, 10); // +8
        expect(run.items).toEqual([it]);
    });

    it('catches at exactly half the paddle plus half an item on either axis, and misses 0.01 beyond', () => {
        const paddleX = 270;
        const px = PADDLE_WIDTH / 2 + ITEM_SIZE / 2; // 67
        const py = PADDLE_HEIGHT / 2 + ITEM_SIZE / 2; // 20
        const catchAt = (x: number, y: number) => {
            const run = quietRun();
            run.lives = 2;
            const it = addItem(run, { x, y, kind: 'life' });
            stepItems(run, 0, paddleX);
            return { run, it };
        };
        const right = catchAt(270 + px, 700);
        expect(right.run.items).toEqual([]);
        expect(right.run.lives).toBe(3);
        expect(right.run.removedItemIds).toEqual([right.it.id]);
        expect(catchAt(270 - px, 700).run.lives).toBe(3);
        expect(catchAt(270, 700 - py).run.lives).toBe(3);
        expect(catchAt(270, 700 + py).run.lives).toBe(3);
        expect(catchAt(270 + px + 0.01, 700).run.items).toHaveLength(1);
        expect(catchAt(270 - px - 0.01, 700).run.items).toHaveLength(1);
        expect(catchAt(270, 700 - py - 0.01).run.items).toHaveLength(1);
        expect(catchAt(270, 700 + py + 0.01).run.items).toHaveLength(1);
    });

    it('catches up to half the wide paddle plus half an item while the wide effect runs', () => {
        const run = quietRun();
        run.wideTimer = 4;
        run.lives = 2;
        addItem(run, { x: 270 + 97, y: 700, kind: 'life' }); // 85 + 12
        stepItems(run, 0, 270);
        expect(run.lives).toBe(3);
        run.wideTimer = 4;
        addItem(run, { x: 270 + 97.01, y: 700, kind: 'life' });
        stepItems(run, 0, 270);
        expect(run.lives).toBe(3);
        expect(run.items).toHaveLength(1);
    });

    it('is lost only once its center is below height + ITEM_SIZE / 2, with no effect', () => {
        const run = quietRun();
        const edge = addItem(run, { x: 100, y: H + ITEM_SIZE / 2, kind: 'life' });
        stepItems(run, 0, AWAY);
        expect(run.items).toEqual([edge]); // exactly at the exit line is not out
        stepItems(run, 0.01, AWAY); // +1.6 px
        expect(run.items).toEqual([]);
        expect(run.removedItemIds).toEqual([edge.id]);
        expect(run.wideTimer).toBe(0);
        expect(run.lives).toBe(LIVES);
    });

    it('wide sets the timer to ITEM_WIDE_DURATION and another wide resets it instead of stacking', () => {
        const run = quietRun();
        addItem(run, { x: 270, y: 700, kind: 'wide' });
        stepItems(run, 0, 270);
        expect(run.wideTimer).toBe(ITEM_WIDE_DURATION);
        expect(ITEM_WIDE_DURATION).toBe(8);
        run.wideTimer = 3;
        addItem(run, { x: 270, y: 700, kind: 'wide' });
        stepItems(run, 0, 270);
        expect(run.wideTimer).toBe(8);
    });

    it('life adds one up to LIVES and does nothing at the cap', () => {
        const run = quietRun();
        run.lives = 2;
        addItem(run, { x: 270, y: 700, kind: 'life' });
        stepItems(run, 0, 270);
        expect(run.lives).toBe(3);
        addItem(run, { x: 270, y: 700, kind: 'life' });
        stepItems(run, 0, 270);
        expect(run.lives).toBe(LIVES);
        expect(run.lives).toBe(3);
        expect(run.items).toEqual([]);
    });
});

describe('stepRun: items from defeated enemies', () => {
    it('drops at the defeated enemy center, drawing one rng to drop and one for the kind', () => {
        const run = quietRun();
        const e = bottomLeft(run);
        const at = { x: e.rect.x, y: e.rect.y };
        killerOf(run, e);
        const draws = scripted(0.09, 0.49);
        stepRun(run, 0, AWAY, draws.rng);
        expect(run.kills).toHaveLength(1);
        expect(run.items).toHaveLength(1);
        expect(run.items[0]).toMatchObject({ x: at.x, y: at.y, kind: 'life' });
        expect(draws.calls()).toBe(2);
        expect(draws.left()).toBe(0);
    });

    it('draws only the drop roll when nothing drops', () => {
        const run = quietRun();
        killerOf(run, bottomLeft(run));
        const draws = scripted(0.1);
        stepRun(run, 0, AWAY, draws.rng);
        expect(run.items).toEqual([]);
        expect(draws.calls()).toBe(1);
    });

    it('drops a wide item when the kind draw is at or above ITEM_LIFE_SHARE', () => {
        const run = quietRun();
        killerOf(run, bottomLeft(run));
        const draws = scripted(0.0, 0.5);
        stepRun(run, 0, AWAY, draws.rng);
        expect(run.items.map((it) => it.kind)).toEqual(['wide']);
    });

    it('draws for two enemies killed in the same frame, in the order their balls hit them', () => {
        const run = quietRun();
        const [e1, e2] = [run.formation.enemies[12], run.formation.enemies[15]];
        const at1 = { x: e1.rect.x, y: e1.rect.y };
        const at2 = { x: e2.rect.x, y: e2.rect.y };
        killerOf(run, e1);
        killerOf(run, e2);
        const draws = scripted(0.09, 0.0, 0.09, 0.9); // life for e1, wide for e2
        stepRun(run, 0, AWAY, draws.rng);
        expect(run.items.map((it) => [it.x, it.y, it.kind])).toEqual([
            [at1.x, at1.y, 'life'],
            [at2.x, at2.y, 'wide'],
        ]);
        expect(draws.calls()).toBe(4);
    });

    it('draws nothing for a tough enemy until the hit that brings it down', () => {
        const run = quietRun();
        const e = bottomLeft(run);
        e.kind = 'tough';
        e.hp = 2;
        killerOf(run, e);
        const first = scripted();
        stepRun(run, 0, AWAY, first.rng);
        expect(e.hp).toBe(1);
        expect(run.items).toEqual([]);
        expect(first.calls()).toBe(0);
        killerOf(run, e);
        const second = scripted(0.09, 0.0);
        stepRun(run, 0, AWAY, second.rng);
        expect(run.killedEnemyIds).toContain(e.id);
        expect(run.items).toHaveLength(1);
        expect(run.items[0].kind).toBe('life');
        expect(second.calls()).toBe(2);
    });

    it('drops for the boss and draws nothing for the small fry swept away when it falls', () => {
        const run = quietRun();
        const boss = run.formation.enemies.find((e) => e.kind === 'boss')!;
        const at = { x: boss.rect.x, y: boss.rect.y };
        boss.hp = 1;
        killerOf(run, boss);
        const draws = scripted(0.09, 0.6);
        stepRun(run, 0, AWAY, draws.rng);
        expect(run.bossDown).toBe(true);
        expect(run.swept.length).toBeGreaterThan(0);
        expect(draws.calls()).toBe(2);
        expect(run.items).toHaveLength(1);
        expect(run.items[0]).toMatchObject({ x: at.x, y: at.y, kind: 'wide' });
    });
});

describe('stepRun: items in play', () => {
    it('moves items in playing and waveClear, and freezes them in ending', () => {
        const run = quietRun();
        const it = addItem(run, { x: 100, y: 300 });
        stepRun(run, 0.05, AWAY, half);
        expect(it.y).toBeCloseTo(308, 10);
        run.phase = 'waveClear';
        run.phaseTimer = 1;
        stepRun(run, 0.05, AWAY, half);
        expect(it.y).toBeCloseTo(316, 10);

        // An enemy ball leaving the bottom starts ending; the next frames freeze the item and do not catch it.
        const ending = quietRun();
        ending.lives = 1;
        const frozen = addItem(ending, { x: 270, y: 300 });
        addBall(ending, { x: 100, y: H + 8, vy: 240 });
        stepRun(ending, 0.01, AWAY, half);
        expect(ending.phase).toBe('ending');
        expect(frozen.y).toBeCloseTo(301.6, 10);
        stepRun(ending, 0.05, AWAY, half);
        expect(frozen.y).toBeCloseTo(301.6, 10);
        frozen.y = 700;
        stepRun(ending, 0.05, 270, half);
        expect(ending.items).toEqual([frozen]); // not picked up either
        expect(ending.wideTimer).toBe(0);
    });

    it('keeps falling and can be picked up during waveClear, and clears the rest at the next wave', () => {
        const run = quietRun();
        run.phase = 'waveClear';
        run.phaseTimer = 1;
        run.lives = 2;
        addItem(run, { x: 270, y: 700, kind: 'life' });
        stepRun(run, 0, 270, half);
        expect(run.lives).toBe(3);
        expect(run.items).toEqual([]);

        run.wideTimer = 4;
        run.phase = 'waveClear';
        run.phaseTimer = 0.01;
        const left = addItem(run, { x: 200, y: 300, kind: 'life' });
        stepRun(run, 0.02, AWAY, half);
        expect(run.wave).toBe(2);
        expect(run.items).toEqual([]);
        expect(run.removedItemIds).toContain(left.id);
        expect(run.wideTimer).toBeCloseTo(4 - 0.02, 10);
    });

    it('startWave clears items on its own too', () => {
        const run = quietRun();
        const it = addItem(run, { x: 200, y: 300 });
        startWave(run, half);
        expect(run.items).toEqual([]);
        expect(run.removedItemIds).toContain(it.id);
    });

    it('a wide caught this frame widens the paddle from the next frame (balls this frame use the old width)', () => {
        const run = quietRun();
        const ball = addBall(run, { x: 270 + 80, y: 690, vy: 240 }); // too far for 110 (64), inside 170 (94)
        addItem(run, { x: 270, y: 700, kind: 'wide' });
        stepRun(run, 0.01, 270, half);
        expect(run.wideTimer).toBe(8);
        expect(run.caught).toEqual([]);
        expect(ball.owner).toBe('enemy');
        stepRun(run, 0.01, 270, half);
        expect(ball.owner).toBe('mine');
        expect(ball.tier).toBe(1);
    });

    it('a wide effect that ends this frame no longer catches: the timer runs out before the balls', () => {
        const run = quietRun();
        run.wideTimer = 0.005;
        const ball = addBall(run, { x: 270 + 80, y: 690, vy: 240 });
        stepRun(run, 0.01, 270, half);
        expect(run.wideTimer).toBe(0);
        expect(run.caught).toEqual([]);
        expect(ball.owner).toBe('enemy');
    });

    it('adds the life item before subtracting the enemy balls that leave in the same frame', () => {
        const run = quietRun();
        run.lives = 2;
        addItem(run, { x: 270, y: 700, kind: 'life' });
        addBall(run, { x: 100, y: H + 8, vy: 240 });
        stepRun(run, 0.01, 270, half);
        expect(run.lives).toBe(2); // 2 + 1 - 1
        expect(run.livesLost).toBe(1);
        expect(run.phase).toBe('playing');
    });

    it('with 1 life, a life item and two escaping enemy balls end the run with livesLost 2', () => {
        const run = quietRun();
        run.lives = 1;
        addItem(run, { x: 270, y: 700, kind: 'life' });
        addBall(run, { x: 100, y: H + 8, vy: 240 });
        addBall(run, { x: 400, y: H + 8, vy: 240 });
        stepRun(run, 0.01, 270, half);
        expect(run.lives).toBe(0);
        expect(run.livesLost).toBe(2);
        expect(run.phase).toBe('ending');
    });

    it('a life item on the danger-line frame still leaves 0 lives (livesLost 2 after the item)', () => {
        const run = quietRun();
        run.lives = 1;
        addItem(run, { x: 270, y: 700, kind: 'life' });
        const f = run.formation;
        const bottom = Math.max(...f.enemies.map((e) => e.rect.y + e.rect.h / 2));
        f.enemies.forEach((e) => (e.rect.y += run.dangerY - bottom - f.drop + 0.01));
        f.offsetX = 58.99; // right edge just short of the right wall: the next small step turns
        stepRun(run, 0.01, 270, half);
        expect(run.invaded).toBe(true);
        expect(run.lives).toBe(0);
        expect(run.livesLost).toBe(2);
        expect(run.phase).toBe('ending');
    });
});

describe('wide paddle physics', () => {
    const ball = (x: number): Ball => ({ id: 1, x, y: 700, vx: 0, vy: 100, owner: 'enemy', tier: 1 });

    it('hitsPaddle uses the width it is given (94 caught with 170, 94.01 not, 94 not with 110)', () => {
        expect(hitsPaddle(ball(270 + 94), 270, 700, 170)).toBe(true);
        expect(hitsPaddle(ball(270 + 94.01), 270, 700, 170)).toBe(false);
        expect(hitsPaddle(ball(270 + 94), 270, 700)).toBe(false);
        expect(hitsPaddle(ball(270 + 64), 270, 700)).toBe(true);
    });

    it('catchBall takes offset over the wide half width: centre + 85 is offset 1 (60 degrees)', () => {
        const edge: Ball = { id: 1, x: 270 + 85, y: 690, vx: 0, vy: 240, owner: 'enemy', tier: 1 };
        catchBall(edge, 270, 700, 170);
        const want = paddleBounce(1);
        expect(edge.vx).toBeCloseTo(want.vx, 10);
        expect(edge.vy).toBeCloseTo(want.vy, 10);
        const half: Ball = { id: 2, x: 270 + 42.5, y: 690, vx: 0, vy: 240, owner: 'enemy', tier: 1 };
        catchBall(half, 270, 700, 170);
        const wantHalf = paddleBounce(0.5);
        expect(half.vx).toBeCloseTo(wantHalf.vx, 10);
        expect(half.vy).toBeCloseTo(wantHalf.vy, 10);
    });

    it('clamps the paddle centre inside the walls for the wide width ([93, 447])', () => {
        expect(FIELD_LEFT + 170 / 2).toBe(93);
        expect(FIELD_RIGHT - 170 / 2).toBe(447);
        expect(clampPaddle(1000, 170)).toBe(447);
        expect(clampPaddle(0, 170)).toBe(93);
        expect(clampPaddle(447, 170)).toBe(447);
        expect(clampPaddle(93, 170)).toBe(93);
        expect(clampPaddle(440, 170)).toBe(440);
        expect(clampPaddle(440)).toBe(440);
        expect(nextPaddleX(270, 1000, false, false, 0.1, 170)).toBe(447);
        expect(nextPaddleX(270, 0, false, false, 0.1, 170)).toBe(93);
        expect(nextPaddleX(445, null, false, true, 10, 170)).toBe(447);
        expect(nextPaddleX(95, null, true, false, 10, 170)).toBe(93);
    });

    it('aimPath uses the wide reach (94) and the wide offset (85)', () => {
        const run = createRun(792, () => 0.5);
        run.wideTimer = 4;
        run.formation.enemies = [];
        const aimBall = (x: number): Ball => ({ id: 1, x, y: 400, vx: 0, vy: 240, owner: 'enemy', tier: 1 });
        const out = createAimPath();
        run.balls = [aimBall(270 + 94)];
        aimPath(run, 270, out);
        expect(out.pts.length).toBeGreaterThan(0);
        run.balls = [aimBall(270 + 94.01)];
        aimPath(run, 270, out);
        expect(out.pts).toEqual([]);
        run.balls = [aimBall(270 + 85)];
        aimPath(run, 270, out);
        expect(out.pts.length).toBeGreaterThan(3);
        const dx = out.pts[2] - out.pts[0];
        const dy = out.pts[3] - out.pts[1];
        const want = paddleBounce(1);
        expect(dx / -dy).toBeCloseTo(want.vx / -want.vy, 9);
    });
});

describe('Title demo with items', () => {
    it('falls and picks up items in the demo Run', () => {
        const d = createDemoState(3);
        d.run.lives = 2;
        d.run.items.push({ id: d.run.nextId++, x: 270, y: 530, kind: 'life' });
        stepDemo(d, 0.05);
        expect(d.run.lives).toBe(3);
        expect(d.run.items).toEqual([]);
    });

    it('the bot does not aim for items, and aims with the wide width while wide', () => {
        const d = createDemoState(1);
        const run = d.run;
        run.balls = [{ id: 1, x: 200, y: 413, vx: 0, vy: 240, owner: 'enemy', tier: 1 }];
        run.formation.enemies = [{ id: 1, col: 0, row: 0, kind: 'normal', baseX: 500, rect: { x: 500, y: 450, w: 56, h: 30 } }];
        const normal = demoBot(run);
        expect(normal.targetX).toBeCloseTo(200 - PADDLE_WIDTH / 2, 6);
        run.items.push({ id: run.nextId++, x: 100, y: 300, kind: 'life' });
        expect(demoBot(run)).toEqual(normal);
        run.wideTimer = 4;
        expect(demoBot(run).targetX).toBeCloseTo(200 - 85, 6); // 115
        // The wide range stops the target at 93 (normal would stop at 63).
        run.balls = [{ id: 1, x: 17, y: 413, vx: 0, vy: 240, owner: 'enemy', tier: 1 }];
        expect(demoBot(run).targetX).toBe(93);
        run.wideTimer = 0;
        expect(demoBot(run).targetX).toBe(63);
    });

    it('stepDemo uses the wide clamp while wide', () => {
        const d = createDemoState(1);
        d.run.wideTimer = 4;
        d.run.balls = [];
        d.paddleX = 470;
        stepDemo(d, 0.05); // bot only drifts (150 px/s x 0.05 = 7.5), the clamp keeps it at 447
        expect(d.paddleX).toBe(447);
    });

    it('stepDemo clamps the paddle right away when it picks up a wide item at an edge', () => {
        for (const [x, want] of [
            [470, 447],
            [70, 93],
        ] as const) {
            const d = createDemoState(1);
            d.run.balls = [];
            d.paddleX = x;
            d.run.items.push({ id: d.run.nextId++, x, y: d.run.paddleY, kind: 'wide' });
            stepDemo(d, 0.001);
            expect(d.run.wideTimer).toBe(ITEM_WIDE_DURATION);
            expect(d.paddleX).toBe(want);
        }
    });
});
