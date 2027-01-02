import { describe, expect, it } from 'vitest';
import {
    FIXED_DT,
    INVULN_SEC,
    ITEM_OFFSCREEN,
    ITEM_R,
    ITEM_X_MARGIN,
    LIVES,
    PLAYER_H,
    PLAYER_W,
    SCREEN_WIDTH,
    STAGES,
    STAGE_ITEMS,
} from '../params';
import { type Bullet } from './bullets';
import { enemiesFor, spikesFor } from './hazards';
import { type Item, itemTouchesPlayer, itemY, stageItems } from './items';
import { createSim, resolveHits, stepSim, type Sim } from './sim';
import { rectsOverlap, wallsFor } from './walls';

const [ONE, TWO, THREE] = STAGES;
const idle = () => 0;

/** Keeps the run quiet so only the item rules move. */
const quiet = (s: Sim): Sim => {
    s.field.spawnTimer = 1e9;
    s.field.warns.length = 0;
    s.field.bullets.length = 0;
    return s;
};

/**
 * Puts the view at `viewTop` with the player safely inside it, then runs one fixed step (the view
 * scrolls a little during the step, so the spawn/drop boundary is tested with a 1 px margin).
 */
const frameAt = (s: Sim, viewTop: number, dt = FIXED_DT) => {
    s.viewTop = viewTop;
    s.player.y = viewTop + 300;
    s.player.x = SCREEN_WIDTH / 2;
    s.player.vy = 0;
    stepSim(s, 0, 0, dt, idle);
};

/** Runs exactly one fixed step with no input (the pickup and barrier tests below). */
const step = (s: Sim) => stepSim(s, 0, 0, FIXED_DT, idle);

const bulletOn = (s: Sim): Bullet => ({ x: s.player.x, y: s.player.y - 10, vx: 0, vy: 0 });

describe('item data', () => {
    it('has no items on stage 1 and lists the stages 2 and 3 slots as the spec table does', () => {
        expect(stageItems(ONE)).toEqual([]);
        expect(stageItems(TWO)).toEqual([
            { topMeters: 45, x: 270, kind: 'heal' },
            { topMeters: 75, x: 80, kind: 'barrier' },
            { topMeters: 110, x: 280, kind: 'heal' },
            { topMeters: 145, x: 60, kind: 'barrier' },
            { topMeters: 175, x: 260, kind: 'heal' },
            { topMeters: 205, x: 90, kind: 'barrier' },
        ]);
        expect(stageItems(THREE)).toEqual([
            { topMeters: 40, x: 80, kind: 'heal' },
            { topMeters: 65, x: 280, kind: 'barrier' },
            { topMeters: 95, x: 60, kind: 'heal' },
            { topMeters: 125, x: 280, kind: 'barrier' },
            { topMeters: 150, x: 60, kind: 'heal' },
            { topMeters: 180, x: 280, kind: 'barrier' },
            { topMeters: 215, x: 70, kind: 'heal' },
        ]);
        expect(STAGE_ITEMS[1]).toBeUndefined();
    });

    it('puts every item inside the reachable area and clear of walls, spikes and enemy bands', () => {
        for (const stage of [TWO, THREE]) {
            const defs = stageItems(stage);
            expect(defs.length).toBeGreaterThan(0);
            for (const height of [528, 779]) {
                const startY = Math.round(height * 0.5);
                const walls = wallsFor(stage, startY);
                const spikes = spikesFor(stage, startY);
                const enemies = enemiesFor(stage, startY);
                for (const def of defs) {
                    // The player's centre moves in [PLAYER_W/2, W - PLAYER_W/2] and the pickup reaches ITEM_R.
                    expect(def.x).toBeGreaterThanOrEqual(ITEM_X_MARGIN);
                    expect(def.x).toBeLessThanOrEqual(SCREEN_WIDTH - ITEM_X_MARGIN);
                    expect(def.x).toBeGreaterThanOrEqual(PLAYER_W / 2);
                    expect(def.x).toBeLessThanOrEqual(SCREEN_WIDTH - PLAYER_W / 2);
                    expect(def.topMeters).toBeGreaterThan(0);
                    expect(def.topMeters).toBeLessThan(stage.goalMeters);
                    const y = itemY(startY, def);
                    const box = { x: def.x - ITEM_R, y: y - ITEM_R, w: ITEM_R * 2, h: ITEM_R * 2 };
                    for (const w of walls) expect(rectsOverlap(box, w)).toBe(false);
                    for (const sp of spikes) expect(rectsOverlap(box, sp)).toBe(false);
                    // Enemies move across the screen, so no item sits in an enemy's height band.
                    for (const e of enemies) {
                        const band = { x: 0, y: e.y, w: SCREEN_WIDTH, h: e.h };
                        expect(rectsOverlap(box, band)).toBe(false);
                    }
                }
            }
        }
    });
});

describe('createSim item state', () => {
    it('starts with no items, no barrier and the first slot next, on every stage', () => {
        for (const stage of [ONE, TWO, THREE]) {
            const s = createSim(528, stage);
            expect(s.items).toEqual([]);
            expect(s.nextItem).toBe(0);
            expect(s.barrier).toBe(false);
        }
    });
});

describe('item spawning', () => {
    it('spawns a slot when its centre reaches the top edge of the view, not before (stage 2, 45 m)', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 2; // a heal slot only appears while a life is missing
        const y = itemY(s.startY, stageItems(TWO)[0]); // 264 - 450 = -186
        expect(y).toBe(-186);
        frameAt(s, y + 1); // the centre is still above the top edge after the step's scroll
        expect(s.items).toEqual([]);
        expect(s.nextItem).toBe(0);
        frameAt(s, y);
        expect(s.items).toEqual([{ kind: 'heal', x: 270, y }]);
        expect(s.nextItem).toBe(1);
    });

    it('does not spawn a heal slot at full lives, and spawns the next barrier slot anyway', () => {
        const s = quiet(createSim(528, TWO));
        expect(s.lives).toBe(LIVES);
        frameAt(s, -186);
        expect(s.items).toEqual([]);
        expect(s.nextItem).toBe(1); // the 45 m heal slot was passed
        frameAt(s, -486); // 75 m barrier
        expect(s.items).toEqual([{ kind: 'barrier', x: 80, y: -486 }]);
    });

    it('spawns a barrier slot at full lives and a heal slot on stage 3 when a life is missing', () => {
        const s = quiet(createSim(528, THREE));
        frameAt(s, -386); // 65 m barrier: 264 - 650; the 40 m heal is skipped at full lives
        expect(s.items).toEqual([{ kind: 'barrier', x: 280, y: -386 }]);
        const hurt = quiet(createSim(528, THREE));
        hurt.lives = 2;
        frameAt(hurt, -136); // 40 m heal: 264 - 400
        expect(hurt.items).toEqual([{ kind: 'heal', x: 80, y: -136 }]);
    });

    it('drops an item after its centre falls ITEM_OFFSCREEN below the bottom edge', () => {
        const s = quiet(createSim(528, TWO));
        s.nextItem = stageItems(TWO).length;
        const item: Item = { kind: 'barrier', x: 100, y: -200 };
        s.items.push(item);
        frameAt(s, -200 - 528 - ITEM_OFFSCREEN + 1); // centre still within the bottom edge + ITEM_OFFSCREEN after the scroll
        expect(s.items).toHaveLength(1);
        frameAt(s, -200 - 528 - ITEM_OFFSCREEN - 1);
        expect(s.items).toEqual([]);
    });
});

describe('item pickup', () => {
    const placeItem = (s: Sim, kind: Item['kind']): Item => {
        const item: Item = { kind, x: s.player.x, y: s.player.y - PLAYER_H / 2 };
        s.nextItem = stageItems(s.stage).length;
        s.items.push(item);
        return item;
    };

    it('heal restores one life (lives < LIVES) and removes the item', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 2;
        placeItem(s, 'heal');
        step(s);
        expect(s.lives).toBe(3);
        expect(s.items).toEqual([]);
    });

    it('heal never goes above LIVES', () => {
        const s = quiet(createSim(528, TWO));
        placeItem(s, 'heal');
        step(s);
        expect(s.lives).toBe(LIVES);
        expect(s.items).toEqual([]);
    });

    it('barrier sets the barrier flag and removes the item', () => {
        const s = quiet(createSim(528, THREE));
        placeItem(s, 'barrier');
        step(s);
        expect(s.barrier).toBe(true);
        expect(s.items).toEqual([]);
    });

    it('picks up touching at exactly ITEM_R and misses just beyond it', () => {
        const player = { x: 180, y: 264 };
        const item = (x: number, y: number): Item => ({ kind: 'heal', x, y });
        // right side of the box: x = 190, y inside [236, 264]
        expect(itemTouchesPlayer(item(180 + PLAYER_W / 2 + ITEM_R, 250), player)).toBe(true);
        expect(itemTouchesPlayer(item(180 + PLAYER_W / 2 + ITEM_R + 0.01, 250), player)).toBe(false);
        // left side
        expect(itemTouchesPlayer(item(180 - PLAYER_W / 2 - ITEM_R, 250), player)).toBe(true);
        expect(itemTouchesPlayer(item(180 - PLAYER_W / 2 - ITEM_R - 0.01, 250), player)).toBe(false);
        // bottom edge
        expect(itemTouchesPlayer(item(180, 264 + ITEM_R), player)).toBe(true);
        expect(itemTouchesPlayer(item(180, 264 + ITEM_R + 0.01), player)).toBe(false);
        // inside the box
        expect(itemTouchesPlayer(item(180, 250), player)).toBe(true);
    });
});

describe('barrier', () => {
    it('blocks one hit: no life lost, bullets removed, barrier spent and invulnerability starts', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 2;
        s.barrier = true;
        s.field.bullets.push(bulletOn(s));
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(2);
        expect(s.barrier).toBe(false);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.field.bullets).toHaveLength(0);
        expect(s.hitCause).toBeNull();
    });

    it('blocks a fatal hit (lives 1) without ending the run', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 1;
        s.barrier = true;
        s.field.bullets.push(bulletOn(s));
        step(s);
        expect(s.outcome).toBeNull();
        expect(s.lives).toBe(1);
        expect(s.barrier).toBe(false);
        expect(s.invuln).toBe(INVULN_SEC);
    });

    it('then behaves like the usual invulnerability: the next hit after it runs out costs a life', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 2;
        s.barrier = true;
        s.field.bullets.push(bulletOn(s));
        resolveHits(s);
        // while invulnerable another bullet passes through
        s.field.bullets.push(bulletOn(s));
        resolveHits(s);
        expect(s.lives).toBe(2);
        expect(s.field.bullets).toHaveLength(1);
        // once the invulnerability is gone the next hit takes a life
        s.invuln = 0;
        resolveHits(s);
        expect(s.lives).toBe(1);
        expect(s.hitCause).toBe('bullet');
    });

    it('blocks a spike hit, keeps the spike and sets the invulnerability; the spike hits again after it', () => {
        const s = quiet(createSim(528, TWO));
        const spike = s.spikes[1]; // 100 m, x 170..202, in the air away from the walls
        s.viewTop = -900;
        s.player.x = spike.x + spike.w / 2;
        s.player.y = spike.y + spike.h + 10; // the box overlaps the spike
        s.barrier = true;
        step(s);
        expect(s.lives).toBe(3);
        expect(s.barrier).toBe(false);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.spikes).toHaveLength(3);
        expect(s.outcome).toBeNull();
        s.invuln = 0;
        step(s);
        expect(s.lives).toBe(2);
        expect(s.hitCause).toBe('spike');
    });

    it('taking a barrier while one is held keeps a single block', () => {
        const s = quiet(createSim(528, TWO));
        s.nextItem = stageItems(TWO).length;
        s.items.push({ kind: 'barrier', x: s.player.x, y: s.player.y - PLAYER_H / 2 });
        s.barrier = true;
        step(s);
        expect(s.barrier).toBe(true);
        s.invuln = 0;
        s.field.bullets.push(bulletOn(s));
        resolveHits(s);
        expect(s.barrier).toBe(false);
        s.field.bullets.push(bulletOn(s));
        s.invuln = 0;
        resolveHits(s);
        expect(s.lives).toBe(2);
    });

    it('a barrier picked up in the same frame as a hit blocks that hit', () => {
        const s = quiet(createSim(528, TWO));
        s.nextItem = stageItems(TWO).length;
        s.items.push({ kind: 'barrier', x: s.player.x, y: s.player.y - PLAYER_H / 2 });
        s.field.bullets.push(bulletOn(s));
        step(s);
        expect(s.lives).toBe(3);
        expect(s.barrier).toBe(false);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.outcome).toBeNull();
    });

    it('a heal picked up in the same frame as a hit restores first, then the hit takes one', () => {
        const s = quiet(createSim(528, TWO));
        s.lives = 2;
        s.nextItem = stageItems(TWO).length;
        s.items.push({ kind: 'heal', x: s.player.x, y: s.player.y - PLAYER_H / 2 });
        s.field.bullets.push(bulletOn(s));
        step(s);
        expect(s.lives).toBe(2); // 2 -> 3 (heal) -> 2 (hit)
        expect(s.outcome).toBeNull();
        expect(s.invuln).toBe(INVULN_SEC);
    });
});

describe('stage 1 regression with a fixed rng column', () => {
    /** A small deterministic generator (mulberry32). */
    const mulberry = (seed: number) => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    it('spawns no items and keeps the exact warnings and rng draws of stage 1', () => {
        const rng = mulberry(7);
        let calls = 0;
        const counted = () => {
            calls++;
            return rng();
        };
        const s = createSim(528, ONE);
        s.invuln = 1e9;
        const seen = new WeakSet<object>();
        const spawned: [number, number, number, number, boolean, boolean, boolean][] = [];
        for (let frame = 0; frame < 480 && !s.outcome; frame++) {
            stepSim(s, 0, 0, 1 / 60, counted);
            expect(s.items).toEqual([]);
            for (const w of s.field.warns) {
                if (seen.has(w)) continue;
                seen.add(w);
                spawned.push([frame, Number(w.x.toFixed(4)), w.vx, w.vy, !!w.homing, !!w.wobble, !!w.stop]);
            }
        }
        expect(s.outcome).toBeNull();
        expect(s.items).toEqual([]);
        expect(spawned).toEqual([
            [60, 17.886, 0, 200, false, false, false],
            [132, 246.0775, 0, 200, false, false, false],
            [205, 168.7892, 0, 200, false, false, false],
            [277, 256.3009, 0, 200, false, false, false],
            [350, 267.6778, 0, 200, false, false, false],
            [422, 136.1623, 0, 200, false, false, false],
        ]);
        expect(calls).toBe(18); // 3 draws per warning, none for items
    });
});
