import { describe, expect, it } from 'vitest';
import {
    ENEMY_H,
    ENEMY_W,
    FIXED_DT,
    INVULN_SEC,
    LIVES,
    PLATFORM_H,
    PLATFORM_W,
    PLAYER_W,
    PX_PER_METER,
    SCREEN_WIDTH,
    SPIKE_H,
    SPIKE_W,
    STAGES,
    type StageDef,
} from '../params';
import type { Bullet } from './bullets';
import {
    type Enemy,
    enemiesFor,
    enemyTouchesPlayer,
    spikeTouchesPlayer,
    spikesFor,
    stepEnemies,
} from './hazards';
import { resultTexts } from './layout';
import { createWidePlatform, type Player } from './physics';
import { createSim, resolveHits, startYFor, stepSim, type Sim } from './sim';
import { type Rect, rectsOverlap, type Wall, wallsFor } from './walls';

const [ONE, TWO, THREE] = STAGES;
const H = 528;
const START_Y = 264; // startYFor(528)
const idle = () => 0;

const quiet = (s: Sim): Sim => {
    s.field.spawnTimer = 1e9;
    return s;
};

const playerAt = (x: number, y: number): Player => ({ x, y, vy: 0, onGround: false, lock: 0 });

/** Standing on the stage 2 wall top (55 m) inside the spike that sits there. */
const standOnStage2WallSpike = (): Sim => {
    const s = quiet(createSim(H, TWO));
    s.player.x = 146;
    s.player.y = -286; // 55 m wall top
    s.player.vy = 0;
    s.player.onGround = true;
    s.viewTop = s.player.y - 300;
    s.highestFeetY = s.player.y;
    return s;
};

/** Standing on a wide platform over the stage 3 first enemy (70 m), with the enemy on the player. */
const holdStage3EnemyOnPlayer = (): Sim => {
    const s = quiet(createSim(H, THREE));
    s.player.x = 80;
    s.player.y = -410; // inside the 70 m enemy band (y -436..-414)
    s.player.vy = 0;
    s.player.onGround = true;
    s.viewTop = s.player.y - 300;
    s.highestFeetY = s.player.y;
    s.platforms.push(createWidePlatform('ground', s.player.y, PLATFORM_H));
    s.enemies[0].x = s.player.x;
    return s;
};

const bulletOn = (s: Sim): Bullet => ({ x: s.player.x, y: s.player.y - 10, vx: 0, vy: 0 });

/** Free x intervals of the screen at the y band [top, bottom] (obstacles block). */
const freeIntervals = (obstacles: readonly Rect[], top: number, bottom: number): [number, number][] => {
    const covered = obstacles
        .filter((o) => o.y < bottom && o.y + o.h > top)
        .map((o): [number, number] => [Math.max(0, o.x), Math.min(SCREEN_WIDTH, o.x + o.w)])
        .sort((a, b) => a[0] - b[0]);
    const free: [number, number][] = [];
    let x = 0;
    for (const [a, b] of covered) {
        if (a > x) free.push([x, a]);
        x = Math.max(x, b);
    }
    if (x < SCREEN_WIDTH) free.push([x, SCREEN_WIDTH]);
    return free;
};

/** Whether the free space (walls and spikes blocked) connects the start to the goal height. */
const reachesGoal = (stage: StageDef, height: number): boolean => {
    const startY = startYFor(height);
    const goalY = startY - stage.goalMeters * PX_PER_METER;
    const walls: Wall[] = wallsFor(stage, startY);
    const obstacles: Rect[] = [...walls, ...spikesFor(stage, startY)];
    const edges = [
        ...new Set([goalY, startY, ...obstacles.flatMap((o) => [o.y, o.y + o.h])]),
    ].sort((a, b) => a - b);
    const bands = edges.slice(0, -1).map((top, i) => freeIntervals(obstacles, top, edges[i + 1]));
    const bottomBand = bands.length - 1;
    const seen = bands.map(() => new Set<number>());
    const queue: { band: number; interval: number }[] = [];
    bands[bottomBand].forEach(([a, b], i) => {
        if (a <= SCREEN_WIDTH / 2 && SCREEN_WIDTH / 2 <= b) {
            seen[bottomBand].add(i);
            queue.push({ band: bottomBand, interval: i });
        }
    });
    for (let head = 0; head < queue.length; head++) {
        const { band, interval } = queue[head];
        if (band === 0) return true;
        const [a, b] = bands[band][interval];
        const above = band - 1;
        bands[above].forEach(([c, d], j) => {
            if (seen[above].has(j) || !(a < d && c < b)) return;
            seen[above].add(j);
            queue.push({ band: above, interval: j });
        });
    }
    return false;
};

describe('hazard data', () => {
    it('has no spikes or enemies on stage 1', () => {
        expect(spikesFor(ONE, START_Y)).toEqual([]);
        expect(enemiesFor(ONE, START_Y)).toEqual([]);
        const s = createSim(H, ONE);
        expect(s.spikes).toEqual([]);
        expect(s.enemies).toEqual([]);
    });

    it('places fixed spikes on stages 2 and 3, and enemies only on stage 3', () => {
        expect(SPIKE_W).toBe(32);
        expect(SPIKE_H).toBe(20);
        expect(ENEMY_W).toBe(26);
        expect(ENEMY_H).toBe(22);
        expect(wallsFor(TWO, START_Y)).toHaveLength(2);
        expect(spikesFor(TWO, START_Y)).toEqual([
            { x: 130, y: -306, w: SPIKE_W, h: SPIKE_H },
            { x: 170, y: -736, w: SPIKE_W, h: SPIKE_H },
            { x: 240, y: -1106, w: SPIKE_W, h: SPIKE_H },
        ]);
        expect(enemiesFor(TWO, START_Y)).toEqual([]);
        expect(spikesFor(THREE, START_Y)).toEqual([
            { x: 90, y: -206, w: SPIKE_W, h: SPIKE_H },
            { x: 140, y: -936, w: SPIKE_W, h: SPIKE_H },
            { x: 150, y: -1406, w: SPIKE_W, h: SPIKE_H },
        ]);
        expect(enemiesFor(THREE, START_Y)).toEqual([
            { x: 80, y: -436, w: ENEMY_W, h: ENEMY_H, vx: 60 },
            { x: 280, y: -1036, w: ENEMY_W, h: ENEMY_H, vx: -75 },
            { x: 180, y: -1736, w: ENEMY_W, h: ENEMY_H, vx: 90 },
        ]);
    });

    it('creates the spikes and enemies inside createSim for their stage', () => {
        const two = createSim(H, TWO);
        expect(two.spikes).toEqual(spikesFor(TWO, START_Y));
        expect(two.enemies).toEqual([]);
        const three = createSim(H, THREE);
        expect(three.spikes).toEqual(spikesFor(THREE, START_Y));
        expect(three.enemies).toEqual(enemiesFor(THREE, START_Y));
    });

    it('moves with startY when the screen height changes (H = 520 -> 260, H = 779 -> 390)', () => {
        expect(spikesFor(TWO, startYFor(520))[0].y).toBe(260 - 57 * PX_PER_METER);
        expect(spikesFor(THREE, startYFor(779))[2].y).toBe(390 - 167 * PX_PER_METER);
        expect(enemiesFor(THREE, startYFor(520))[0].y).toBe(260 - 70 * PX_PER_METER);
        expect(enemiesFor(THREE, startYFor(779))[2].y).toBe(390 - 200 * PX_PER_METER);
    });
});

describe('enemy movement', () => {
    const mover = (over: Partial<Enemy> = {}): Enemy => ({ x: 100, y: 0, w: ENEMY_W, h: ENEMY_H, vx: 60, ...over });

    it('moves the centre x by vx x dt and leaves y alone', () => {
        const e = mover();
        stepEnemies([e], 0.5);
        expect(e.x).toBe(130);
        expect(e.y).toBe(0);
        expect(e.vx).toBe(60);
    });

    it('turns at the right edge and stays on screen', () => {
        const e = mover({ x: SCREEN_WIDTH - ENEMY_W / 2 - 1, vx: 60 });
        stepEnemies([e], 0.1);
        expect(e.x).toBe(SCREEN_WIDTH - ENEMY_W / 2);
        expect(e.vx).toBe(-60);
        stepEnemies([e], 0.5);
        expect(e.x).toBeLessThan(SCREEN_WIDTH - ENEMY_W / 2);
        expect(e.vx).toBe(-60);
    });

    it('turns at the left edge', () => {
        const e = mover({ x: ENEMY_W / 2 + 1, vx: -75 });
        stepEnemies([e], 0.1);
        expect(e.x).toBe(ENEMY_W / 2);
        expect(e.vx).toBe(75);
        stepEnemies([e], 0.5);
        expect(e.x).toBeGreaterThan(ENEMY_W / 2);
        expect(e.vx).toBe(75);
    });

    it('keeps moving away from an edge without flipping', () => {
        const e = mover({ x: ENEMY_W / 2, vx: 60 });
        stepEnemies([e], 0.1);
        expect(e.x).toBe(ENEMY_W / 2 + 6);
        expect(e.vx).toBe(60);
    });

    it('is stepped by stepSim before bullets (stage 3)', () => {
        const s = quiet(createSim(H, THREE));
        stepSim(s, 0, 0, 0.1, idle);
        expect(s.enemies.map((e) => e.x)).toEqual([86, 272.5, 189]);
        expect(s.outcome).toBeNull();
        // a reset starts the enemies at the definition positions again
        expect(createSim(H, THREE).enemies.map((e) => e.x)).toEqual([80, 280, 180]);
    });
});

describe('hazard touch geometry', () => {
    it('spike: positive overlap only; touching edges does not count', () => {
        const spike = { x: 130, y: -306, w: SPIKE_W, h: SPIKE_H };
        expect(spikeTouchesPlayer(spike, playerAt(130 - PLAYER_W / 2, -286))).toBe(false); // right edge on left edge
        expect(spikeTouchesPlayer(spike, playerAt(130 - PLAYER_W / 2 + 0.01, -286))).toBe(true);
        expect(spikeTouchesPlayer(spike, playerAt(146, spike.y))).toBe(false); // feet on the spike top
        expect(spikeTouchesPlayer(spike, playerAt(146, spike.y + 0.01))).toBe(true);
        expect(spikeTouchesPlayer(spike, playerAt(146, -286))).toBe(true);
        expect(spikeTouchesPlayer(spike, playerAt(10, -286))).toBe(false);
    });

    it('enemy: positive overlap only; touching edges does not count', () => {
        const enemy: Enemy = { x: 80, y: -436, w: ENEMY_W, h: ENEMY_H, vx: 60 };
        const left = enemy.x - ENEMY_W / 2;
        expect(enemyTouchesPlayer(enemy, playerAt(left - PLAYER_W / 2, -410))).toBe(false);
        expect(enemyTouchesPlayer(enemy, playerAt(left - PLAYER_W / 2 + 0.01, -410))).toBe(true);
        expect(enemyTouchesPlayer(enemy, playerAt(80, enemy.y))).toBe(false);
        expect(enemyTouchesPlayer(enemy, playerAt(80, enemy.y + 0.01))).toBe(true);
        expect(enemyTouchesPlayer(enemy, playerAt(80, -410))).toBe(true);
        expect(enemyTouchesPlayer(enemy, playerAt(300, -410))).toBe(false);
    });
});

describe('resolveHits with hazards', () => {
    it('loses one life on a spike, keeps the spike and starts invulnerability', () => {
        const s = standOnStage2WallSpike();
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(LIVES - 1);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.hitCause).toBe('spike');
        expect(s.spikes).toHaveLength(3);
        expect(s.outcome).toBeNull();
    });

    it('loses one life on an enemy, keeps the enemy and starts invulnerability', () => {
        const s = holdStage3EnemyOnPlayer();
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(LIVES - 1);
        expect(s.invuln).toBe(INVULN_SEC);
        expect(s.hitCause).toBe('enemy');
        expect(s.enemies).toHaveLength(3);
        expect(s.outcome).toBeNull();
    });

    it('is fatal on the last life by a spike or an enemy', () => {
        const spike = standOnStage2WallSpike();
        spike.lives = 1;
        expect(resolveHits(spike)).toBe(true);
        expect(spike.lives).toBe(0);
        expect(spike.hitCause).toBe('spike');
        expect(spike.invuln).toBe(0);

        const enemy = holdStage3EnemyOnPlayer();
        enemy.lives = 1;
        expect(resolveHits(enemy)).toBe(true);
        expect(enemy.lives).toBe(0);
        expect(enemy.hitCause).toBe('enemy');
        expect(enemy.invuln).toBe(0);
    });

    it('is fatal for a bullet on the last life and keeps the bullet cause', () => {
        const s = quiet(createSim(H, ONE));
        s.lives = 1;
        s.field.bullets.push(bulletOn(s));
        expect(resolveHits(s)).toBe(true);
        expect(s.hitCause).toBe('bullet');
    });

    it('does not lose a life on a hazard while invulnerable, and keeps the hazard', () => {
        const s = standOnStage2WallSpike();
        s.invuln = 0.5;
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(LIVES);
        expect(s.hitCause).toBeNull();
        expect(s.spikes).toHaveLength(3);
    });

    it('treats invuln 0.001 as invulnerable and 0 as a hit for spikes and enemies', () => {
        for (const make of [standOnStage2WallSpike, holdStage3EnemyOnPlayer]) {
            const safe = make();
            safe.invuln = 0.001;
            expect(resolveHits(safe)).toBe(false);
            expect(safe.lives).toBe(LIVES);
            expect(safe.hitCause).toBeNull();

            const hit = make();
            hit.invuln = 0;
            expect(resolveHits(hit)).toBe(false);
            expect(hit.lives).toBe(LIVES - 1);
            expect(hit.invuln).toBe(INVULN_SEC);
        }
    });

    it('uses the cause of the frame that takes the last life, replacing an earlier hit cause', () => {
        const s = standOnStage2WallSpike();
        s.lives = 2;
        expect(resolveHits(s)).toBe(false); // spike: 2 -> 1, not fatal
        expect(s.lives).toBe(1);
        expect(s.hitCause).toBe('spike');
        s.invuln = 0; // invulnerability ran out
        s.player.x = 10; // clear of the spike
        s.field.bullets.push(bulletOn(s));
        stepSim(s, 0, 0, 1 / 60, idle); // bullet: 1 -> 0
        expect(s.lives).toBe(0);
        expect(s.outcome).toBe('hit');
        expect(s.hitCause).toBe('bullet');
    });

    it('counts one life per frame with a bullet and a spike, removes only the bullet', () => {
        const s = standOnStage2WallSpike();
        s.field.bullets.push(bulletOn(s), bulletOn(s));
        expect(resolveHits(s)).toBe(false);
        expect(s.lives).toBe(LIVES - 1);
        expect(s.field.bullets).toHaveLength(0);
        expect(s.spikes).toHaveLength(3);
        expect(s.hitCause).toBe('bullet');
    });

    it('picks the hit cause by priority bullet > enemy > spike', () => {
        const enemyAndSpike = holdStage3EnemyOnPlayer();
        enemyAndSpike.spikes.push({
            x: enemyAndSpike.player.x - SPIKE_W / 2,
            y: enemyAndSpike.player.y - SPIKE_H,
            w: SPIKE_W,
            h: SPIKE_H,
        });
        expect(resolveHits(enemyAndSpike)).toBe(false);
        expect(enemyAndSpike.lives).toBe(LIVES - 1);
        expect(enemyAndSpike.hitCause).toBe('enemy');

        const all = holdStage3EnemyOnPlayer();
        all.spikes.push({
            x: all.player.x - SPIKE_W / 2,
            y: all.player.y - SPIKE_H,
            w: SPIKE_W,
            h: SPIKE_H,
        });
        all.field.bullets.push(bulletOn(all));
        expect(resolveHits(all)).toBe(false);
        expect(all.lives).toBe(LIVES - 1);
        expect(all.hitCause).toBe('bullet');
    });
});

describe('stepSim with hazards', () => {
    it('reduces lives while still overlapping a spike after the invulnerability ends, up to hit', () => {
        const s = standOnStage2WallSpike();
        stepSim(s, 0, 0, 1 / 60, idle); // two fixed steps: the hit in the first, one tick of invulnerability in the second
        expect(s.lives).toBe(2);
        expect(s.invuln).toBeCloseTo(INVULN_SEC - FIXED_DT, 10);
        expect(s.outcome).toBeNull();
        let frames = 0;
        while (s.lives === 2 && frames < 300) {
            stepSim(s, 0, 0, 1 / 60, idle);
            frames++;
        }
        expect(frames).toBeGreaterThan(60); // invulnerability held for about 1.5 s
        expect(frames).toBeLessThan(120);
        expect(s.lives).toBe(1);
        // the invulnerability restarted: at most one tick of the rest of its frame has gone by
        expect(s.invuln).toBeGreaterThanOrEqual(INVULN_SEC - FIXED_DT);
        expect(s.invuln).toBeLessThanOrEqual(INVULN_SEC);
        expect(s.outcome).toBeNull();
        frames = 0;
        while (s.lives === 1 && frames < 300) {
            stepSim(s, 0, 0, 1 / 60, idle);
            frames++;
        }
        expect(s.lives).toBe(0);
        expect(s.outcome).toBe('hit');
        expect(s.hitCause).toBe('spike');
        expect(s.spikes).toHaveLength(3);
    });

    it('reduces lives while still overlapping an enemy after the invulnerability ends, up to hit', () => {
        const s = holdStage3EnemyOnPlayer();
        stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.lives).toBe(2);
        expect(s.invuln).toBeCloseTo(INVULN_SEC - FIXED_DT, 10);
        let frames = 0;
        while (s.lives === 2 && frames < 300) {
            s.enemies[0].x = s.player.x; // keep the enemy overlapping the player
            stepSim(s, 0, 0, 1 / 60, idle);
            frames++;
        }
        expect(frames).toBeGreaterThan(60);
        expect(frames).toBeLessThan(120);
        expect(s.lives).toBe(1);
        expect(s.outcome).toBeNull();
        frames = 0;
        while (s.lives === 1 && frames < 300) {
            s.enemies[0].x = s.player.x;
            stepSim(s, 0, 0, 1 / 60, idle);
            frames++;
        }
        expect(s.lives).toBe(0);
        expect(s.outcome).toBe('hit');
        expect(s.hitCause).toBe('enemy');
    });

    it('keeps stage 1 free of hazards in live play', () => {
        const s = quiet(createSim(H, ONE));
        for (let i = 0; i < 120; i++) stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.spikes).toEqual([]);
        expect(s.enemies).toEqual([]);
        expect(s.lives).toBe(LIVES);
    });
});

describe('Result reasons by hit cause', () => {
    it('uses the reason matching the cause, defaulting to bullet', () => {
        expect(resultTexts('hit', 137, TWO, 'spike')).toEqual({
            title: 'ゲームオーバー',
            reason: 'トゲに当たった',
            height: '高さ 137 / 220 m',
        });
        expect(resultTexts('hit', 137, THREE, 'enemy').reason).toBe('敵に当たった');
        expect(resultTexts('hit', 137, ONE, 'bullet').reason).toBe('弾に当たった');
        expect(resultTexts('hit', 137).reason).toBe('弾に当たった');
        expect(resultTexts('left-behind', 12, ONE, 'spike').reason).toBe('下に取り残された');
        expect(resultTexts('clear', 200, ONE, 'spike').reason).toBe('ゴールにとうたつ！');
    });
});

describe('hazards can be avoided and the goal reached', () => {
    it.each(STAGES)('stage $number: walls and spikes leave a connected corridor to the goal', (stage) => {
        for (const height of [520, 528, 779]) expect(reachesGoal(stage, height)).toBe(true);
    });

    it.each([TWO, THREE])('stage $number: every spike band has free gaps wider than PLATFORM_W', (stage) => {
        const walls = wallsFor(stage, START_Y);
        const spikes = spikesFor(stage, START_Y);
        expect(spikes.length).toBeGreaterThan(0);
        for (const sp of spikes) {
            const gaps = freeIntervals([...walls, ...spikes], sp.y, sp.y + sp.h);
            expect(gaps.length).toBeGreaterThan(0);
            for (const [a, b] of gaps) expect(b - a).toBeGreaterThan(PLATFORM_W);
        }
    });

    it('keeps spikes clear of wall bodies and of each other', () => {
        for (const stage of [TWO, THREE]) {
            const walls = wallsFor(stage, START_Y);
            const spikes = spikesFor(stage, START_Y);
            for (const sp of spikes) for (const w of walls) expect(rectsOverlap(sp, w)).toBe(false);
            for (let i = 0; i < spikes.length; i++) {
                for (let j = i + 1; j < spikes.length; j++) expect(rectsOverlap(spikes[i], spikes[j])).toBe(false);
            }
        }
    });

    it('places stage 3 enemies in clear horizontal bands with room to pass', () => {
        const walls = wallsFor(THREE, START_Y);
        const spikes = spikesFor(THREE, START_Y);
        const enemies = enemiesFor(THREE, START_Y);
        expect(enemies.length).toBeGreaterThan(0);
        for (const e of enemies) {
            const sweep: Rect = { x: 0, y: e.y, w: SCREEN_WIDTH, h: e.h };
            for (const w of walls) expect(rectsOverlap(sweep, w)).toBe(false);
            for (const sp of spikes) expect(rectsOverlap(sweep, sp)).toBe(false);
            // wherever the enemy is, one side is wider than PLATFORM_W to slip past
            for (const cx of [ENEMY_W / 2, SCREEN_WIDTH / 2, SCREEN_WIDTH - ENEMY_W / 2]) {
                const widest = Math.max(cx - ENEMY_W / 2, SCREEN_WIDTH - (cx + ENEMY_W / 2));
                expect(widest).toBeGreaterThan(PLATFORM_W);
            }
        }
    });
});
