import { describe, expect, it } from 'vitest';
import { getCell, getTowerLevel, setCell } from './board';
import {
    SPLASH_DAMAGE_BY_LEVEL,
    SPLASH_INTERVAL_BY_LEVEL,
    SPLASH_RADIUS_BY_LEVEL,
    SPLASH_RANGE_BY_LEVEL,
    SPLASH_UPGRADE_COSTS,
    TURRET_DAMAGE_BY_LEVEL,
    TURRET_INTERVAL_BY_LEVEL,
    TURRET_RANGE_BY_LEVEL,
    TURRET_UPGRADE_COSTS,
    UPGRADE_MAX_LEVEL
} from './config';
import {
    closeTowerPanel,
    createGame,
    FAILURE_NO_COINS,
    type GameState,
    selectTool,
    startWave,
    tapCell,
    towerRange,
    upgradeCost,
    upgradeSelected,
    update
} from './world';

// Straight path on a terrain-less board: S is (270, 124), G is (270, 740), 616 px long.
const PATH_X = 270;
const PATH_Y0 = 124;

function enemyAt(s: GameState, traveled: number, hp = 100) {
    const e: GameState['enemies'][number] = { id: s.nextEnemyId++, hp, maxHp: hp, traveled, x: PATH_X, y: PATH_Y0 + traveled };
    s.enemies.push(e);
    return e;
}

/** A wave 1 with one tower at column 5, upgraded to `level`, and no automatic spawning. */
function waveWithTower(kind: 'turret' | 'splash', col: number, row: number, level: number): GameState {
    const s = createGame();
    s.coins = 1000;
    selectTool(s, kind);
    expect(tapCell(s, col, row)).toBe('placed');
    for (let l = 1; l < level; l++) {
        expect(tapCell(s, col, row)).toBe('selected');
        expect(upgradeSelected(s)).toBe('upgraded');
    }
    startWave(s);
    s.spawned = 8;
    return s;
}

describe('upgrade constants (spec: 砲台のアップグレード)', () => {
    it('maxes out at level 3 with costs 20/35 for turrets and 30/50 for splash towers', () => {
        expect(UPGRADE_MAX_LEVEL).toBe(3);
        expect(TURRET_UPGRADE_COSTS).toEqual([20, 35]);
        expect(SPLASH_UPGRADE_COSTS).toEqual([30, 50]);
        expect(upgradeCost('turret', 1)).toBe(20);
        expect(upgradeCost('turret', 2)).toBe(35);
        expect(upgradeCost('turret', 3)).toBeNull();
        expect(upgradeCost('splash', 1)).toBe(30);
        expect(upgradeCost('splash', 2)).toBe(50);
        expect(upgradeCost('splash', 3)).toBeNull();
    });

    it('keeps the original values at level 1 and raises every stat per level', () => {
        expect(TURRET_RANGE_BY_LEVEL).toEqual([112, 126, 140]);
        expect(TURRET_INTERVAL_BY_LEVEL).toEqual([0.5, 0.42, 0.35]);
        expect(TURRET_DAMAGE_BY_LEVEL).toEqual([1, 2, 3]);
        expect(SPLASH_RANGE_BY_LEVEL).toEqual([90, 100, 110]);
        expect(SPLASH_RADIUS_BY_LEVEL).toEqual([40, 46, 52]);
        expect(SPLASH_INTERVAL_BY_LEVEL).toEqual([1.0, 0.85, 0.7]);
        expect(SPLASH_DAMAGE_BY_LEVEL).toEqual([1, 2, 3]);
        expect(towerRange('turret', 1)).toBe(112);
        expect(towerRange('turret', 3)).toBe(140);
        expect(towerRange('splash', 2)).toBe(100);
    });

    it.each(SPLASH_INTERVAL_BY_LEVEL)('keeps splash interval %s above DT_MAX', (interval) => {
        expect(interval).toBeGreaterThan(0.1);
    });

    it.each(TURRET_INTERVAL_BY_LEVEL)('keeps turret interval %s above DT_MAX', (interval) => {
        expect(interval).toBeGreaterThan(0.1);
    });
});

describe('selecting a tower (砲台を選ぶ)', () => {
    it('selects a turret or splash tower tapped in build phase and moves the selection to another tower', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'turret');
        setCell(s.board, 1, 0, 'splash');
        expect(tapCell(s, 0, 0)).toBe('selected');
        expect(s.selected).toEqual({ col: 0, row: 0 });
        expect(tapCell(s, 1, 0)).toBe('selected');
        expect(s.selected).toEqual({ col: 1, row: 0 });
    });

    it('clears a failure message when a tower is selected', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'turret');
        s.failure = FAILURE_NO_COINS;
        expect(tapCell(s, 0, 0)).toBe('selected');
        expect(s.failure).toBeNull();
    });

    it('does not select walls or slow towers and leaves their tap ignored', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'wall');
        setCell(s.board, 1, 0, 'slow');
        s.failure = FAILURE_NO_COINS;
        expect(tapCell(s, 0, 0)).toBe('ignored');
        expect(tapCell(s, 1, 0)).toBe('ignored');
        expect(s.selected).toBeNull();
        expect(s.failure).toBe(FAILURE_NO_COINS);
    });

    it('clears the selection when a tool is chosen, the panel is closed, the wave starts, or another cell is placed on', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'turret');
        tapCell(s, 0, 0);
        selectTool(s, 'wall');
        expect(s.selected).toBeNull();

        tapCell(s, 0, 0);
        closeTowerPanel(s);
        expect(s.selected).toBeNull();

        tapCell(s, 0, 0);
        expect(tapCell(s, 5, 5)).toBe('placed');
        expect(s.selected).toBeNull();

        tapCell(s, 0, 0);
        expect(startWave(s)).toBe(true);
        expect(s.selected).toBeNull();
    });

    it('clears the selection when a selected tower is sold, and refunds its cost', () => {
        const s = createGame();
        s.coins = 100;
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        tapCell(s, 0, 0);
        selectTool(s, 'sell');
        expect(s.selected).toBeNull();
        expect(tapCell(s, 0, 0)).toBe('sold');
        expect(getCell(s.board, 0, 0)).toBe('empty');
        expect(s.coins).toBe(100 - 25 + 12);
    });

    it('clears a stale selection when a non-tower cell is tapped, even if placing fails there', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'turret');
        tapCell(s, 0, 0);
        s.coins = 0;
        expect(tapCell(s, 1, 1)).toBe('failed');
        expect(s.selected).toBeNull();
    });

    it('does not select anything during a wave', () => {
        const s = createGame();
        setCell(s.board, 0, 0, 'turret');
        startWave(s);
        expect(tapCell(s, 0, 0)).toBe('ignored');
        expect(s.selected).toBeNull();
    });
});

describe('upgrading (強化)', () => {
    it('deducts the upgrade cost and raises the level, keeping the tower selected', () => {
        const s = createGame();
        s.coins = 100;
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        expect(tapCell(s, 0, 0)).toBe('selected');
        expect(upgradeSelected(s)).toBe('upgraded');
        expect(s.coins).toBe(100 - 25 - 20);
        expect(getTowerLevel(s.board, 0, 0)).toBe(2);
        expect(s.selected).toEqual({ col: 0, row: 0 });
        expect(upgradeSelected(s)).toBe('upgraded');
        expect(s.coins).toBe(100 - 25 - 20 - 35);
        expect(getTowerLevel(s.board, 0, 0)).toBe(3);
    });

    it('charges 30 then 50 for a splash tower and stops at level 3', () => {
        const s = createGame();
        s.coins = 200;
        selectTool(s, 'splash');
        tapCell(s, 0, 0);
        tapCell(s, 0, 0);
        expect(upgradeSelected(s)).toBe('upgraded');
        expect(s.coins).toBe(200 - 40 - 30);
        expect(upgradeSelected(s)).toBe('upgraded');
        expect(s.coins).toBe(200 - 40 - 30 - 50);
        expect(getTowerLevel(s.board, 0, 0)).toBe(3);
        expect(upgradeSelected(s)).toBe('ignored');
        expect(s.coins).toBe(200 - 40 - 30 - 50);
        expect(getTowerLevel(s.board, 0, 0)).toBe(3);
    });

    it('fails with the no-coins message and changes nothing when one coin short', () => {
        const s = createGame();
        s.coins = 25;
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        tapCell(s, 0, 0);
        s.coins = 19;
        expect(upgradeSelected(s)).toBe('failed');
        expect(s.failure).toBe(FAILURE_NO_COINS);
        expect(s.coins).toBe(19);
        expect(getTowerLevel(s.board, 0, 0)).toBe(1);
    });

    it('clears a failure message after a successful upgrade succeeds once coins are enough', () => {
        const s = createGame();
        s.coins = 25;
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        tapCell(s, 0, 0);
        s.coins = 19;
        expect(upgradeSelected(s)).toBe('failed');
        s.coins = 20;
        expect(upgradeSelected(s)).toBe('upgraded');
        expect(s.failure).toBeNull();
        expect(s.coins).toBe(0);
    });

    it('ignores an upgrade with no tower selected, a non-tower selected cell, or outside the build phase', () => {
        const s = createGame();
        expect(upgradeSelected(s)).toBe('ignored');
        s.selected = { col: 0, row: 0 };
        expect(upgradeSelected(s)).toBe('ignored');
        setCell(s.board, 0, 0, 'turret');
        s.selected = { col: 0, row: 0 };
        s.phase = 'wave';
        expect(upgradeSelected(s)).toBe('ignored');
        expect(getTowerLevel(s.board, 0, 0)).toBe(1);
    });

    it('leaves the tower level at 1 and its cost at 25 when it is placed again after being sold', () => {
        const s = createGame();
        s.coins = 200;
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        tapCell(s, 0, 0);
        upgradeSelected(s);
        selectTool(s, 'sell');
        tapCell(s, 0, 0);
        selectTool(s, 'turret');
        tapCell(s, 0, 0);
        expect(getTowerLevel(s.board, 0, 0)).toBe(1);
    });
});

describe('selling an upgraded tower (売却の払い戻し)', () => {
    it.each([
        ['turret', 1, 12],
        ['turret', 2, 22],
        ['turret', 3, 40],
        ['splash', 1, 20],
        ['splash', 2, 35],
        ['splash', 3, 60]
    ] as const)('refunds floor((cost + upgrades) * 0.5) for a level %i %s: %i coins', (kind, level, refund) => {
        const s = createGame();
        s.coins = 500;
        selectTool(s, kind);
        tapCell(s, 0, 0);
        for (let l = 1; l < level; l++) {
            tapCell(s, 0, 0);
            expect(upgradeSelected(s)).toBe('upgraded');
        }
        const beforeSale = s.coins;
        selectTool(s, 'sell');
        expect(tapCell(s, 0, 0)).toBe('sold');
        expect(s.coins).toBe(beforeSale + refund);
        expect(getTowerLevel(s.board, 0, 0)).toBe(1);
        expect(getCell(s.board, 0, 0)).toBe('empty');
    });
});

describe('upgraded turret performance (砲台のレベル別性能)', () => {
    it('level 2 hits 2 damage at range 126 and misses one pixel- beyond (traveled 226)', () => {
        // Turret (6,3) is at (382, 292); the path is x = 270. At traveled 224 the distance is sqrt(112² + 56²) ≈ 125.2.
        const hit = waveWithTower('turret', 6, 3, 2);
        const inRange = enemyAt(hit, 224, 5);
        update(hit, 0);
        expect(inRange.hp).toBe(3);

        const miss = waveWithTower('turret', 6, 3, 2);
        const outOfRange = enemyAt(miss, 226, 5);
        update(miss, 0);
        expect(outOfRange.hp).toBe(5);
    });

    it('level 2 fires at 0.42s: frames 1, 5 and 9 of 10 x 0.1s frames', () => {
        const s = waveWithTower('turret', 5, 3, 2);
        const e = enemyAt(s, 168, 1000);
        const hits: number[] = [];
        for (let frame = 1; frame <= 10; frame++) {
            e.traveled = 168;
            e.x = PATH_X;
            e.y = 292;
            const before = e.hp;
            update(s, 0.1);
            if (e.hp < before) hits.push(frame);
        }
        expect(hits).toEqual([1, 5, 9]);
    });

    it('level 3 hits 3 damage at range 140 (boundary included) and misses just beyond it', () => {
        // Turret (6,3) at (382, 292): dx 112; dy 84 makes exactly 140, dy 85 makes about 140.6.
        const hit = waveWithTower('turret', 6, 3, 3);
        const inRange = enemyAt(hit, 168 + 84, 5);
        update(hit, 0);
        expect(inRange.hp).toBe(2);

        const miss = waveWithTower('turret', 6, 3, 3);
        const outOfRange = enemyAt(miss, 168 + 85, 5);
        update(miss, 0);
        expect(outOfRange.hp).toBe(5);
    });

    it('level 3 fires at 0.35s: frames 1, 4 and 7 of 10 x 0.1s frames', () => {
        const s = waveWithTower('turret', 5, 3, 3);
        const e = enemyAt(s, 168, 1000);
        const hits: number[] = [];
        for (let frame = 1; frame <= 10; frame++) {
            e.traveled = 168;
            e.x = PATH_X;
            e.y = 292;
            const before = e.hp;
            update(s, 0.1);
            if (e.hp < before) hits.push(frame);
        }
        expect(hits).toEqual([1, 4, 7]);
    });
});

describe('upgraded splash tower performance (範囲砲のレベル別性能)', () => {
    it('level 2 reaches 100, hits 2 damage within radius 46 and misses radius 47', () => {
        const s = waveWithTower('splash', 5, 5, 2);
        // Splash tower (5,5) is at (326, 404). Traveled 326 is (270, 450), 72.5 px from the tower.
        const target = enemyAt(s, 326, 10);
        const at46 = enemyAt(s, 280, 10); // (270, 404): 46 px from the target
        const at47 = enemyAt(s, 279, 10); // (270, 403): 47 px from the target
        update(s, 0);
        expect(target.hp).toBe(8);
        expect(at46.hp).toBe(8);
        expect(at47.hp).toBe(10);
    });

    it('level 2 targets at range 100 (traveled 360 is in range; 363 is just outside)', () => {
        const hit = waveWithTower('splash', 5, 5, 2);
        const inRange = enemyAt(hit, 360, 10); // (270, 484): ~97.7 px from the tower
        update(hit, 0);
        expect(inRange.hp).toBe(8);

        const miss = waveWithTower('splash', 5, 5, 2);
        const outOfRange = enemyAt(miss, 363, 10); // ~100.1 px from the tower
        update(miss, 0);
        expect(outOfRange.hp).toBe(10);
    });

    it('level 2 fires at 0.85s: frames 1 and 9 of 10 x 0.1s frames', () => {
        const s = waveWithTower('splash', 5, 5, 2);
        const e = enemyAt(s, 280, 1000);
        const hits: number[] = [];
        for (let frame = 1; frame <= 10; frame++) {
            e.traveled = 280;
            e.x = PATH_X;
            e.y = 404;
            const before = e.hp;
            update(s, 0.1);
            if (e.hp < before) hits.push(frame);
        }
        expect(hits).toEqual([1, 9]);
    });

    it('level 3 reaches 110, hits 3 damage within radius 52 and misses radius 53', () => {
        const hit = waveWithTower('splash', 5, 5, 3);
        const inRange = enemyAt(hit, 374, 10); // (270, 498): sqrt(112² + 94²) ≈ 109.4 px from the tower
        update(hit, 0);
        expect(inRange.hp).toBe(7);

        const miss = waveWithTower('splash', 5, 5, 3);
        const outOfRange = enemyAt(miss, 375, 10); // ~110.3 px from the tower
        update(miss, 0);
        expect(outOfRange.hp).toBe(10);
    });

    it('level 3 splash radius is 52: target at 326 hits 280 (46 px) and 274 (52 px) but not 273 (53 px)', () => {
        const s = waveWithTower('splash', 5, 5, 3);
        const target = enemyAt(s, 326, 10);
        const at52 = enemyAt(s, 274, 10);
        const at53 = enemyAt(s, 273, 10);
        update(s, 0);
        expect(target.hp).toBe(7);
        expect(at52.hp).toBe(7);
        expect(at53.hp).toBe(10);
    });

    it('level 3 fires at 0.7s: frames 1 and 7 of 10 x 0.1s frames', () => {
        const s = waveWithTower('splash', 5, 5, 3);
        const e = enemyAt(s, 280, 1000);
        const hits: number[] = [];
        for (let frame = 1; frame <= 10; frame++) {
            e.traveled = 280;
            e.x = PATH_X;
            e.y = 404;
            const before = e.hp;
            update(s, 0.1);
            if (e.hp < before) hits.push(frame);
        }
        expect(hits).toEqual([1, 7]);
    });

    it('level 2 range is 100 and not 90: an enemy at 97.7 px is hit where level 1 would not reach', () => {
        const lvl1 = waveWithTower('splash', 5, 5, 1);
        const far = enemyAt(lvl1, 360, 10);
        update(lvl1, 0);
        expect(far.hp).toBe(10);
    });
});
