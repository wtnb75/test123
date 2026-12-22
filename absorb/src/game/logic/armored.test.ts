import { describe, expect, it } from 'vitest';
import { ARMORED_PREVIEW_MIN_PLAYER_Y, ARMORED_Y_RATIO, MAX_DT, RELEASE_RADIUS } from './constants';
import { createEnemy, updateEnemy, type Enemy } from './enemy';
import { volleyAngles } from './patterns';
import { previewKills } from './previewFx';
import { contactPoint, shieldBlocks } from './shield';
import { World, type Input, type ReleaseBullet, type ReleaseGroup } from './world';

// Expected values are worked out by hand from docs/spec/armored.md: HP 4, 600 points, hit radius 18, a shield facing
// screen-down that covers 60 degrees to each side (the boundary included).

const S = { width: 768, height: 1024 };
const IDLE: Input = { moveX: 0, moveY: 0, dragX: 0, dragY: 0, release: false };
const CENTRE = { x: 384, y: 400 };
const FRAME = 1 / 60;

/** The point `distance` away from `from`, `degrees` off straight down (positive toward the right). */
function around(from: { x: number; y: number }, degrees: number, distance: number): { x: number; y: number } {
    const a = (degrees * Math.PI) / 180;
    return { x: from.x + Math.sin(a) * distance, y: from.y + Math.cos(a) * distance };
}

/** A playing world with no scheduled spawns. */
function quietWorld(rng: () => number = () => 0.5): World {
    const w = new World(S, rng);
    w.beginPlay();
    w.spawnTimer = w.rammerTimer = w.nextBossAt = w.nextCarrierAt = w.nextLeechAt = 1e9;
    return w;
}

/** An armored enemy already at its station, swaying and not about to fire. */
function place(w: World, x = CENTRE.x, y = CENTRE.y): Enemy {
    const e = createEnemy('armored', 1000 + w.enemies.length, () => 0, S);
    e.x = e.swayCenter = e.stationX = x;
    e.y = e.stationY = y;
    e.state = 'sway';
    e.fireTimer = 1e9;
    w.enemies.push(e);
    return e;
}

/** One release bullet `distance` from the enemy, `degrees` off straight down, flying at its centre. */
function shoot(w: World, e: Enemy, degrees: number, distance = 30): ReleaseGroup {
    const at = around(e, degrees, distance);
    const group: ReleaseGroup = { id: 1, pending: 1, kills: [], lastX: 0, lastY: 0, lastIsBoss: false };
    const b: ReleaseBullet = { ...at, heading: Math.atan2(e.y - at.y, e.x - at.x), age: 0, group, target: null, removed: false };
    w.releaseBullets.push(b);
    w.openGroups.push(group);
    return group;
}

describe('the shield arc', () => {
    it.each([0, 30, -30, 60, -60])('blocks a hit %s degrees off straight down (the boundary included)', (degrees) => {
        expect(shieldBlocks(CENTRE, around(CENTRE, degrees, 22))).toBe(true);
    });

    it.each([60.5, -60.5, 90, -90, 135, 180])('lets a hit %s degrees off straight down through', (degrees) => {
        expect(shieldBlocks(CENTRE, around(CENTRE, degrees, 22))).toBe(false);
    });

    it('finds where a bullet entered the hit circle, even after it flew past the centre', () => {
        const reach = 18 + RELEASE_RADIUS;
        const past = contactPoint({ x: CENTRE.x, y: CENTRE.y - 5, heading: -Math.PI / 2 }, CENTRE, reach, 30);
        expect(past.x).toBeCloseTo(CENTRE.x);
        expect(past.y).toBeCloseTo(CENTRE.y + 22);
    });

    it('goes back no further than the bullet travelled this frame, for one that began inside the circle', () => {
        const at = contactPoint({ x: CENTRE.x, y: CENTRE.y - 15, heading: -Math.PI / 2 }, CENTRE, 22, 10);
        expect(at.y).toBeCloseTo(CENTRE.y - 5);
    });
});

describe('a release bullet hitting an armored enemy', () => {
    it.each([0, 50, -50])('vanishes without damage when it arrives %s degrees off straight down', (degrees) => {
        const w = quietWorld();
        const e = place(w);
        const group = shoot(w, e, degrees);
        w.step(FRAME, IDLE);
        expect(e.hp).toBe(4);
        expect(w.releaseBullets).toHaveLength(0);
        expect(w.openGroups).toHaveLength(0);
        expect(group.kills).toEqual([]);
    });

    it.each([75, -90, 180])('takes 1 HP when it arrives %s degrees off straight down', (degrees) => {
        const w = quietWorld();
        const e = place(w);
        shoot(w, e, degrees);
        w.step(FRAME, IDLE);
        expect(e.hp).toBe(3);
        expect(w.releaseBullets).toHaveLength(0);
    });

    it('is still blocked from below on the longest frame, when it ends up above the centre', () => {
        const w = quietWorld();
        const e = place(w);
        shoot(w, e, 0, 25);
        w.step(MAX_DT, IDLE);
        expect(e.hp).toBe(4);
        expect(w.releaseBullets).toHaveLength(0);
    });

    it('dies at 0 HP, scoring 600 and counting as ARMORED in the breakdown', () => {
        const w = quietWorld();
        const e = place(w);
        e.hp = 1;
        shoot(w, e, 90);
        w.step(FRAME, IDLE);
        expect(w.enemies).toHaveLength(0);
        expect(w.score).toBe(600);
        expect(w.breakdown.armored).toEqual({ count: 1, points: 600 });
        expect(w.defeated.map((d) => d.kind)).toEqual(['armored']);
    });

    it('keeps the multi-kill formula: two killed by one release score (600 + 600) × 1.5', () => {
        const w = quietWorld();
        const a = place(w, 200, 300);
        const b = place(w, 560, 300);
        a.hp = b.hp = 1;
        const group = shoot(w, a, 90);
        const second = shoot(w, b, -90);
        w.openGroups.length = 1;
        w.releaseBullets[1].group = group;
        group.pending = 2;
        expect(second).not.toBe(group);
        w.step(FRAME, IDLE);
        expect(w.score).toBe(1800);
    });
});

describe('releasing from a position (homing and target assignment as usual)', () => {
    function releaseFrom(degrees: number, distance: number, seed: number): number {
        let s = seed;
        const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const w = quietWorld(rng);
        const e = place(w);
        const at = around(e, degrees, distance);
        w.player.x = at.x;
        w.player.y = at.y;
        w.player.invulnerable = 1e9;
        w.stock = 4;
        w.release();
        for (let i = 0; i < 180; i++) w.step(FRAME, IDLE);
        return e.removed ? 0 : e.hp;
    }

    const SEEDS = [1, 7, 42, 1234, 99999];

    it.each([
        [70.5, 230], [-70.5, 230], [90, 220.5], [180, 230]
    ])('kills from %s degrees at %s px, at the edge of where the ring is shown', (degrees, distance) => {
        for (const seed of SEEDS) expect(releaseFrom(degrees, distance, seed)).toBe(0);
    });

    it.each([150, 250, 400])('from straight below at %s px, every bullet is blocked', (distance) => {
        for (const seed of SEEDS) expect(releaseFrom(0, distance, seed)).toBe(4);
    });

    it.each([
        [90, 250], [-90, 250], [90, 330], [135, 200], [-135, 250], [180, 200]
    ])('from %s degrees at %s px (beside or above), the bullets get through', (degrees, distance) => {
        for (const seed of SEEDS) expect(releaseFrom(degrees, distance, seed)).toBe(0);
    });
});

describe('releasing while overlapping an armored enemy (invulnerable)', () => {
    it.each([[0, -5], [10, 0], [-10, 0]])('gets through from %s, %s px off its centre', (dx, dy) => {
        for (const seed of [1, 7, 42, 1234, 99999]) {
            let s = seed;
            const w = quietWorld(() => ((s = (s * 16807) % 2147483647) / 2147483647));
            const e = place(w);
            w.player.x = e.x + dx;
            w.player.y = e.y + dy;
            w.player.invulnerable = 1e9;
            w.stock = 4;
            w.release();
            w.step(FRAME, IDLE);
            expect(e.removed).toBe(true);
        }
    });
});

describe('the shield direction', () => {
    it('stays screen-down wherever the enemy and the player are', () => {
        for (const [ex, ey, px, py] of [[100, 200, 700, 100], [600, 700, 50, 900], [384, 100, 384, 58]]) {
            const w = quietWorld();
            const e = place(w, ex, ey);
            w.player.x = px;
            w.player.y = py;
            w.player.invulnerable = 1e9;
            for (let i = 0; i < 60; i++) w.step(FRAME, IDLE);
            shoot(w, e, 0);
            w.step(FRAME, IDLE);
            expect(e.hp).toBe(4);
            shoot(w, e, 180);
            w.step(FRAME, IDLE);
            expect(e.hp).toBe(3);
        }
    });
});

describe('the armored enemy', () => {
    const player = { x: 384, y: 900 };
    const ctx = { player, elapsed: 70, rng: () => 0, screen: S };

    it('enters from the top to its station, then sways without attacking and fires every 1.5 s, first after 0.75 s', () => {
        const e = createEnemy('armored', 1, () => 0, S);
        expect(ARMORED_Y_RATIO).toBe(0.4);
        expect(e).toMatchObject({ hp: 4, radius: 18, entry: 'top', stationY: S.height * ARMORED_Y_RATIO });
        while (e.state === 'enter') updateEnemy(e, FRAME, ctx);
        const fired: number[] = [];
        for (let i = 1; i <= 60 * 8; i++) if (updateEnemy(e, FRAME, ctx)) fired.push(i * FRAME);
        expect(e.state).toBe('sway');
        expect(e.y).toBe(S.height * ARMORED_Y_RATIO);
        expect(fired[0]).toBeCloseTo(0.75, 1);
        expect(fired[1] - fired[0]).toBeCloseTo(1.5, 1);
    });

    it('fires one bullet at the player, straight down when their centres coincide', () => {
        expect(volleyAngles('armored', { x: 0, y: 0 }, { x: 10, y: 0 })).toEqual([0]);
        expect(volleyAngles('armored', { x: 5, y: 5 }, { x: 5, y: 5 })).toEqual([Math.PI / 2]);
    });
});

describe('the release preview', () => {
    function preview(degrees: number, stock = 4, distance = 250): { armored: Enemy; out: Enemy[] } {
        const w = quietWorld();
        const armored = place(w, CENTRE.x, 600); // low enough that 250 px above is still clear of the top
        const at = around(armored, degrees, distance);
        w.player.x = at.x;
        w.player.y = at.y;
        w.stock = stock;
        return { armored, out: previewKills(w, [], []) };
    }

    it.each([0, 45, -45, 60, 69.9])('does not ring it while the player is %s degrees off straight down', (degrees) => {
        expect(preview(degrees).out).toEqual([]);
    });

    it.each([70.5, -90, 180])('rings it when the player is %s degrees off straight down and the stock is enough', (degrees) => {
        const { armored, out } = preview(degrees);
        expect(out).toEqual([armored]);
        expect(preview(degrees, 3).out).toEqual([]);
    });

    it('does not ring it from closer than 220 px, where bullets loop round into the shield', () => {
        expect(preview(90, 4, 219).out).toEqual([]);
        expect(preview(180, 4, 100).out).toEqual([]);
        const { armored, out } = preview(90, 4, 220.5);
        expect(out).toEqual([armored]);
    });

    it('does not ring it while the player is so near the top that bullets leave the screen before turning', () => {
        const w = quietWorld();
        const armored = place(w, 400, 150);
        w.stock = 4;
        w.player.x = 100;
        w.player.y = ARMORED_PREVIEW_MIN_PLAYER_Y - 1;
        expect(previewKills(w, [], [])).toEqual([]);
        w.player.y = ARMORED_PREVIEW_MIN_PLAYER_Y;
        expect(previewKills(w, [], [])).toEqual([armored]);
    });

    it('still spends its shortfall on a shielded one, so an enemy behind it gets no false ring', () => {
        const w = quietWorld();
        place(w, CENTRE.x, CENTRE.y);
        const far = createEnemy('grunt', 2, () => 0, S);
        far.x = CENTRE.x;
        far.y = 100;
        w.enemies.push(far);
        w.player.x = CENTRE.x;
        w.player.y = 600;
        w.stock = 5;
        expect(previewKills(w, [], [])).toEqual([]);
        w.stock = 6;
        expect(previewKills(w, [], [])).toEqual([far]);
    });
});
