import { describe, expect, it } from 'vitest';
import { PREVIEW_RING_ALPHA, PREVIEW_RING_COLOR, PREVIEW_RING_MARGIN, PREVIEW_RING_WIDTH, STOCK_MAX } from './constants';
import { createBoss } from './boss';
import { createEnemy, type Enemy } from './enemy';
import { previewKills, previewRingRadius } from './previewFx';
import type { ScreenSize } from './screen';
import { World, type Input, type ReleaseBullet } from './world';

const S: ScreenSize = { width: 1024, height: 768 };
const NONE: Input = { moveX: 0, moveY: 0, dragX: 0, dragY: 0, release: false };

function playingWorld(): World {
    const w = new World(S, () => 0.5);
    w.step(3, NONE);
    w.spawnTimer = Infinity;
    w.rammerTimer = Infinity;
    w.nextLeechAt = Infinity;
    return w;
}

/** A still enemy `dist` px above the player (so a smaller dist is nearer), with the given HP. */
function at(w: World, dist: number, hp: number, kind: 'grunt' | 'heavy' = 'grunt', dx = 0): Enemy {
    const e = createEnemy(kind, 2000 + w.enemies.length, () => 0.5, w.screen);
    e.x = w.player.x + dx;
    e.y = w.player.y - dist;
    e.state = 'dash';
    e.hp = hp;
    e.maxHp = hp;
    w.enemies.push(e);
    return e;
}

function preview(w: World): Enemy[] {
    return [...previewKills(w, [], [])];
}

function ids(list: readonly Enemy[]): number[] {
    return list.map((e) => e.id);
}

function bulletAt(w: World, target: Enemy): void {
    const b: ReleaseBullet = {
        x: w.player.x, y: w.player.y, heading: 0, age: 0, group: { id: 9000, pending: 1, kills: [], level: 0, lastX: 0, lastY: 0, lastIsBoss: false }, target: null, removed: false
    };
    b.target = target;
    target.incoming++;
    w.releaseBullets.push(b);
}

describe('previewKills (hand-worked cases: A = HP 3 nearer, B = HP 2 farther)', () => {
    it('marks nothing when the stock is 0', () => {
        const w = playingWorld();
        at(w, 100, 3);
        w.stock = 0;
        expect(preview(w)).toEqual([]);
    });

    it('marks nothing when the nearest enemy cannot be finished (stock 2 against HP 3)', () => {
        const w = playingWorld();
        at(w, 100, 3);
        at(w, 200, 2);
        w.stock = 2;
        expect(preview(w)).toEqual([]);
    });

    it('marks only A at stock 3 (all bullets go to A, none left for B)', () => {
        const w = playingWorld();
        const a = at(w, 100, 3);
        at(w, 200, 2);
        w.stock = 3;
        expect(ids(preview(w))).toEqual([a.id]);
    });

    it('marks only A at stock 4 (B would get 1 of its 2 bullets)', () => {
        const w = playingWorld();
        const a = at(w, 100, 3);
        at(w, 200, 2);
        w.stock = 4;
        expect(ids(preview(w))).toEqual([a.id]);
    });

    it('marks A and B at stock 5', () => {
        const w = playingWorld();
        const a = at(w, 100, 3);
        const b = at(w, 200, 2);
        w.stock = 5;
        expect(ids(preview(w))).toEqual([a.id, b.id]);
    });

    it('gives the same result at stock 50 as at stock 5 (the surplus round-robin is not used)', () => {
        const w = playingWorld();
        at(w, 100, 3);
        at(w, 200, 2);
        w.stock = 5;
        const five = ids(preview(w));
        w.stock = STOCK_MAX;
        expect(ids(preview(w))).toEqual(five);
    });

    it('serves the enemy nearest the player first, whatever the order in the enemy list', () => {
        const w = playingWorld();
        at(w, 300, 2); // far, listed first
        const near = at(w, 100, 2);
        w.stock = 2;
        expect(ids(preview(w))).toEqual([near.id]);
    });

    it('keeps enemy-list order between enemies at the same distance', () => {
        const w = playingWorld();
        const first = at(w, 100, 1, 'grunt', 0);
        at(w, 100, 1, 'grunt', 0);
        w.stock = 1;
        expect(ids(preview(w))).toEqual([first.id]);
    });

    it('stops at the first enemy it cannot fill, so farther cheap enemies are not marked', () => {
        const w = playingWorld();
        at(w, 100, 5); // needs 5, only 2 in stock
        at(w, 200, 1); // would be affordable on its own
        w.stock = 2;
        expect(preview(w)).toEqual([]);
    });

    it('subtracts bullets already flying at an enemy from its shortfall', () => {
        const w = playingWorld();
        const a = at(w, 100, 3);
        bulletAt(w, a);
        bulletAt(w, a);
        w.stock = 1;
        expect(ids(preview(w))).toEqual([a.id]);
        w.stock = 0;
        expect(preview(w)).toEqual([]);
    });

    it('skips an enemy whose shortfall is 0 and hands its share to the next one', () => {
        const w = playingWorld();
        const covered = at(w, 100, 2);
        bulletAt(w, covered);
        bulletAt(w, covered);
        const next = at(w, 200, 1);
        w.stock = 1;
        expect(ids(preview(w))).toEqual([next.id]);
    });

    it('ignores an enemy that is still off screen, and gives it no bullets', () => {
        const w = playingWorld();
        const off = at(w, 100, 1);
        off.y = -500;
        const on = at(w, 200, 1);
        w.stock = 1;
        expect(ids(preview(w))).toEqual([on.id]);
    });

    it('ignores a removed enemy', () => {
        const w = playingWorld();
        const gone = at(w, 100, 1);
        gone.removed = true;
        w.stock = 1;
        expect(preview(w)).toEqual([]);
    });

    it('marks the boss only once the stock covers its remaining HP', () => {
        const w = playingWorld();
        const boss = createBoss(1, 3000, w.screen);
        boss.x = w.player.x;
        boss.y = w.player.y - 150;
        boss.hp = 12;
        w.enemies.push(boss);
        w.stock = 11;
        expect(preview(w)).toEqual([]);
        w.stock = 12;
        expect(ids(preview(w))).toEqual([boss.id]);
    });

    it.each(['splitter', 'splitterChild', 'carrier', 'leech'] as const)('treats a %s like any other enemy (same rule)', (kind) => {
        const w = playingWorld();
        const e = at(w, 100, 2);
        e.kind = kind;
        w.stock = 1;
        expect(preview(w)).toEqual([]);
        w.stock = 2;
        expect(ids(preview(w))).toEqual([e.id]);
    });

    it('treats a heavy like any other enemy (same rule)', () => {
        const w = playingWorld();
        const h = at(w, 100, 8, 'heavy');
        w.stock = 7;
        expect(preview(w)).toEqual([]);
        w.stock = 8;
        expect(ids(preview(w))).toEqual([h.id]);
    });
});

describe('previewKills while the damage boost runs (2 damage per bullet)', () => {
    /** Fixes the frame's bullet damage at 2, as the start of a playing frame with the damage boost does. */
    function damageBoost(w: World): void {
        w.powerupKind = 'damage';
        w.powerupElapsed = 3;
        w.step(0, NONE);
    }

    it('marks an HP 4 enemy with stock 2 (not 4)', () => {
        const w = playingWorld();
        damageBoost(w);
        const a = at(w, 100, 4);
        w.stock = 2;
        expect(ids(preview(w))).toEqual([a.id]);
        w.stock = 1;
        expect(preview(w)).toEqual([]);
    });

    it('rounds the shortfall up: HP 3 needs 2 bullets', () => {
        const w = playingWorld();
        damageBoost(w);
        const a = at(w, 100, 3);
        w.stock = 2;
        expect(ids(preview(w))).toEqual([a.id]);
        w.stock = 1;
        expect(preview(w)).toEqual([]);
    });

    it('subtracts a homing bullet as 2 damage: HP 3 with one bullet flying is marked at stock 1', () => {
        const w = playingWorld();
        damageBoost(w);
        const a = at(w, 100, 3);
        bulletAt(w, a);
        w.stock = 1;
        expect(ids(preview(w))).toEqual([a.id]);
    });

    it('frees the stock the old damage needed for the next enemy', () => {
        const w = playingWorld();
        damageBoost(w);
        const a = at(w, 100, 4);
        const b = at(w, 200, 2);
        w.stock = 3;
        expect(ids(preview(w))).toEqual([a.id, b.id]);
    });

    it('goes back to 1 damage per bullet once the boost is over', () => {
        const w = playingWorld();
        damageBoost(w);
        w.powerupKind = null;
        w.powerupElapsed = null;
        w.step(0, NONE);
        at(w, 100, 4);
        w.stock = 2;
        expect(preview(w)).toEqual([]);
        w.stock = 4;
        expect(preview(w)).toHaveLength(1);
    });
});

describe('previewKills agrees with World.assignTargets', () => {
    it('marks exactly the short enemies that assignTargets fully serves, across stocks and layouts', () => {
        let seed = 12345;
        const rnd = (): number => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
        };
        let marked = 0;
        let unmarkedShort = 0;
        for (let round = 0; round < 200; round++) {
            const w = playingWorld();
            const n = 1 + Math.floor(rnd() * 6);
            for (let i = 0; i < n; i++) {
                const e = at(w, 30 + Math.floor(rnd() * 400), 1 + Math.floor(rnd() * 8), 'grunt', Math.floor(rnd() * 200) - 100);
                if (rnd() < 0.2) e.y = -300; // off screen
                if (rnd() < 0.3) bulletAt(w, e);
            }
            w.stock = Math.floor(rnd() * (STOCK_MAX + 1));
            const hits = new Set(previewKills(w, [], []));
            const served = new Map<Enemy, number>();
            for (const t of w.assignTargets(w.stock)) served.set(t, (served.get(t) ?? 0) + 1);
            for (const e of w.enemies) {
                const need = Math.max(0, e.hp - e.incoming);
                const expected = need >= 1 && (served.get(e) ?? 0) >= need;
                if (hits.has(e) !== expected) expect.fail(`round ${round}: enemy ${e.id} hp ${e.hp} incoming ${e.incoming} stock ${w.stock}`);
                if (expected) marked++;
                else if (need >= 1) unmarkedShort++;
            }
        }
        expect(marked).toBeGreaterThan(0);
        expect(unmarkedShort).toBeGreaterThan(0);
    });

    it('does not change the world and gives the same answer twice', () => {
        const w = playingWorld();
        const a = at(w, 100, 3);
        const b = at(w, 200, 2);
        bulletAt(w, b);
        w.stock = 4;
        const before = JSON.stringify({ s: w.stock, hp: [a.hp, b.hp], inc: [a.incoming, b.incoming], n: w.releaseBullets.length });
        const first = ids(preview(w));
        const second = ids(preview(w));
        expect(second).toEqual(first);
        expect(JSON.stringify({ s: w.stock, hp: [a.hp, b.hp], inc: [a.incoming, b.incoming], n: w.releaseBullets.length })).toBe(before);
    });

    it('reuses the lists it is given (clears them first, returns the same output list)', () => {
        const w = playingWorld();
        const a = at(w, 100, 1);
        w.stock = 1;
        const out: Enemy[] = [a, a, a];
        const scratch: Enemy[] = [a];
        expect(previewKills(w, out, scratch)).toBe(out);
        expect(ids(out)).toEqual([a.id]);
        w.stock = 0;
        previewKills(w, out, scratch);
        expect(out).toEqual([]);
    });
});

describe('preview ring numbers', () => {
    it('draws the ring at the hit radius plus the margin', () => {
        const w = playingWorld();
        const e = at(w, 100, 1);
        expect(previewRingRadius(e)).toBe(e.radius + 4);
        const boss = createBoss(2, 3001, w.screen);
        expect(previewRingRadius(boss)).toBe(boss.radius + PREVIEW_RING_MARGIN);
    });

    it('has the spec values', () => {
        expect(PREVIEW_RING_MARGIN).toBe(4);
        expect(PREVIEW_RING_WIDTH).toBe(2);
        expect(PREVIEW_RING_COLOR).toBe(0xfff59d);
        expect(PREVIEW_RING_ALPHA).toBe(0.9);
    });
});
