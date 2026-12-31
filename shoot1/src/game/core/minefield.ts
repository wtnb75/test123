import {
    ENEMY_RADIUS, GAME_HEIGHT, GAME_WIDTH, MINE_CHAIN_RADIUS_MULTIPLIER, MINE_EXPLODE_RADIUS,
    MINE_PLACE_GRACE_SEC, MINE_RADIUS, MINE_THROW_ARC_MAX, MINE_THROW_ARC_RATIO, MINE_THROW_DISTANCE,
    MINE_THROW_SEC, MINE_TIMEOUT_SEC, PLAYER_RADIUS
} from './constants';
import { removeBulletsAt, removeEnemiesAt, type EnemyKind, type FieldState } from './field';
import { calcChainExplosionRadius, circlesOverlap, clampPosition, getTargetsInExplosion } from './physics';

// The mines on the field and how their explosions are resolved, without any drawing: the Scene keeps the
// game objects by mine id and draws what a step reports. The order of the steps is the one the Scene used
// before this moved here (docs/spec.md, 技術要件「地雷の core」). Nothing here is random.

/** A mine in the air: where it was thrown from, where it lands, and the arc in between (docs/spec.md 地雷). */
export type MineFlight = {
    fromX: number;
    fromY: number;
    /** The landing point, where the mine becomes a mine. */
    toX: number;
    toY: number;
    /** Sideways bulge of the arc at its middle (signed px, presentation only). */
    arcOffset: number;
    /** Seconds in the air so far. */
    elapsed: number;
};

export type MineBody = {
    id: number;
    x: number;
    y: number;
    /** Seconds since it landed (0 while it is still in the air). */
    age: number;
    /** Present while the mine is flying to its landing point; gone once it has landed. */
    flight?: MineFlight;
};

export type Minefield = {
    mines: MineBody[];
    nextId: number;
};

export type RemovedEnemy = { id: number; x: number; y: number; kind: EnemyKind };

/** One mine going off: what it swept away and whether its blast reaches the player. */
export type Explosion = {
    mineId: number;
    x: number;
    y: number;
    radius: number;
    chainCount: number;
    /** In the enemy list's order: the Scene rolls an item drop for each, in this order. */
    removedEnemies: RemovedEnemy[];
    removedBulletIds: number[];
    hitsPlayer: boolean;
};

export type MinefieldStepInput = {
    dt: number;
    /** The player's position after this frame's movement. */
    playerX: number;
    playerY: number;
    /** Blast boost multiplier on every blast radius this step (1 outside the boost; 1.5 while it runs). */
    blastMultiplier?: number;
};

export type MinefieldHooks = {
    /** Asked per mine, at that moment: false while touching a mine does nothing (the barrier's grace window). */
    playerTouchActive: () => boolean;
    /**
     * The player touched a mine: its explosions (the mine and its chain), already applied to the field. The Scene
     * draws them and settles the failure; return true when that ends the game, which stops the step right there.
     */
    onTouchBurst: (explosions: readonly Explosion[]) => boolean;
};

export type MinefieldStepResult = {
    aborted: boolean;
    /** Every explosion of the mines that were due (timeout, or an enemy touched them), in order. Empty when aborted. */
    explosions: Explosion[];
    /** Some explosion of `explosions` reaches the player. */
    playerHit: boolean;
};

export function createMinefield(): Minefield {
    return { mines: [], nextId: 1 };
}

/** Where a mine has landed (or will land, while still in the air). */
function landingOf(mine: MineBody): { x: number; y: number } {
    return mine.flight ? { x: mine.flight.toX, y: mine.flight.toY } : { x: mine.x, y: mine.y };
}

/** Whether a landing at (x, y) would overlap a mine already there or still in the air. */
function overlapsOnLanding(field: Minefield, x: number, y: number): boolean {
    for (const m of field.mines) {
        const p = landingOf(m);
        if (circlesOverlap(x, y, MINE_RADIUS, p.x, p.y, MINE_RADIUS)) return true;
    }
    return false;
}

function pushMine(field: Minefield, mine: Omit<MineBody, 'id'>): MineBody {
    const added: MineBody = { id: field.nextId, ...mine };
    field.nextId += 1;
    field.mines.push(added);
    return added;
}

/** Places a landed mine at the position unless its landing point would overlap one already there (or in the air). */
export function addMineAt(field: Minefield, x: number, y: number): MineBody | null {
    if (overlapsOnLanding(field, x, y)) return null;
    return pushMine(field, { x, y, age: 0 });
}

/** Where a mine thrown from (fromX, fromY) lands: MINE_THROW_DISTANCE above, kept inside the screen. */
export function mineLandingPoint(fromX: number, fromY: number): { x: number; y: number } {
    return clampPosition(fromX, fromY - MINE_THROW_DISTANCE, MINE_RADIUS, GAME_WIDTH, GAME_HEIGHT);
}

/**
 * Throws a mine from (fromX, fromY): it flies in an arc for MINE_THROW_SEC to its landing point and becomes a
 * mine there. Returns the new flying mine, or null when its landing point would overlap another mine's landing
 * point (a mine still in the air counts).
 */
export function throwMineAt(field: Minefield, fromX: number, fromY: number): MineBody | null {
    const to = mineLandingPoint(fromX, fromY);
    if (overlapsOnLanding(field, to.x, to.y)) return null;
    // the arc bows toward the middle of the screen so it stays visible at the side edges
    const side = fromX <= GAME_WIDTH / 2 ? 1 : -1;
    const distance = Math.hypot(to.x - fromX, to.y - fromY);
    const flight: MineFlight = {
        fromX, fromY, toX: to.x, toY: to.y,
        arcOffset: side * Math.min(MINE_THROW_ARC_MAX, distance * MINE_THROW_ARC_RATIO),
        elapsed: 0
    };
    return pushMine(field, { x: fromX, y: fromY, age: 0, flight });
}

/** Where a flying mine is when `t` (0 to 1) of its flight time has passed. */
export function mineFlightPosition(flight: MineFlight, t: number): { x: number; y: number } {
    const k = Math.max(0, Math.min(1, t));
    return {
        x: flight.fromX + (flight.toX - flight.fromX) * k + flight.arcOffset * 4 * k * (1 - k),
        y: flight.fromY + (flight.toY - flight.fromY) * k
    };
}

/** Advances a flying mine by dt; once MINE_THROW_SEC is reached it lands (age 0) and is a mine from then on. */
function advanceFlight(mine: MineBody, flight: MineFlight, dt: number): void {
    flight.elapsed = Math.min(MINE_THROW_SEC, flight.elapsed + dt);
    if (flight.elapsed >= MINE_THROW_SEC) {
        mine.x = flight.toX;
        mine.y = flight.toY;
        mine.age = 0;
        delete mine.flight;
        return;
    }
    const p = mineFlightPosition(flight, flight.elapsed / MINE_THROW_SEC);
    mine.x = p.x;
    mine.y = p.y;
}

/**
 * Sets off one mine and, depth first, the mines its blast reaches (each one's radius is bigger by
 * MINE_CHAIN_RADIUS_MULTIPLIER). Appends each explosion to `out` (this one first) and returns whether any of
 * them reaches the player. A mine already in `visited` does nothing.
 */
function explode(
    mines: Minefield, field: FieldState, mine: MineBody, visited: Set<number>, chainCount: number,
    blastMultiplier: number, input: MinefieldStepInput, out: Explosion[]
): boolean {
    if (visited.has(mine.id)) return false;
    visited.add(mine.id);

    const radius = calcChainExplosionRadius(
        MINE_EXPLODE_RADIUS * blastMultiplier, MINE_CHAIN_RADIUS_MULTIPLIER, chainCount
    );

    const index = mines.mines.indexOf(mine);
    if (index !== -1) mines.mines.splice(index, 1);

    // the mines this blast reaches are collected before anything is swept, from those still on the field
    // (a mine still in the air is not a mine yet and is never set off by a blast)
    const chained: MineBody[] = [];
    for (const other of mines.mines) {
        if (visited.has(other.id) || other.flight) continue;
        const dx = mine.x - other.x;
        const dy = mine.y - other.y;
        if (dx * dx + dy * dy <= radius * radius) chained.push(other);
    }

    // A tough enemy takes one point per explosion (never twice from the same blast) and stays in the
    // list until its last point is gone; only the enemies removed here are reported.
    const removedEnemies: RemovedEnemy[] = [];
    const removedIndices: number[] = [];
    for (const i of getTargetsInExplosion(mine.x, mine.y, radius, field.enemies)) {
        const enemy = field.enemies[i];
        const hp = enemy.hp ?? 1;
        if (hp > 1) {
            enemy.hp = hp - 1;
        } else {
            removedIndices.push(i);
            removedEnemies.push({ id: enemy.id, x: enemy.x, y: enemy.y, kind: enemy.kind });
        }
    }
    removeEnemiesAt(field, removedIndices);
    const removedBulletIds = removeBulletsAt(field, getTargetsInExplosion(mine.x, mine.y, radius, field.bullets));

    const hitsPlayer = circlesOverlap(mine.x, mine.y, radius, input.playerX, input.playerY, PLAYER_RADIUS);
    out.push({ mineId: mine.id, x: mine.x, y: mine.y, radius, chainCount, removedEnemies, removedBulletIds, hitsPlayer });

    let anyHitsPlayer = hitsPlayer;
    for (const next of chained) {
        if (explode(mines, field, next, visited, chainCount + 1, blastMultiplier, input, out)) anyHitsPlayer = true;
    }
    return anyHitsPlayer;
}

/**
 * One update of the mines, after the enemies and bullets have moved. Ages every mine; a mine that timed out, or
 * that an enemy touches, is due to explode; a mine the player touches explodes at once (its own set of
 * exploded mines) and the hooks decide whether the step goes on. The due mines then explode together, sharing
 * one set of exploded mines, in the order they became due.
 */
export function stepMinefield(
    mines: Minefield, field: FieldState, input: MinefieldStepInput, hooks: MinefieldHooks
): MinefieldStepResult {
    const blastMultiplier = input.blastMultiplier ?? 1;
    const due: MineBody[] = [];
    // a copy: a touched mine explodes inside the loop (and chains), and the player may survive it behind a barrier
    for (const mine of [...mines.mines]) {
        if (!mines.mines.includes(mine)) continue;
        if (mine.flight) {
            // in the air: only the flight advances; it reacts to nothing until it lands
            advanceFlight(mine, mine.flight, input.dt);
            continue;
        }
        mine.age += input.dt;

        if (mine.age >= MINE_TIMEOUT_SEC) {
            due.push(mine);
            continue;
        }

        if (field.enemies.some((e) => circlesOverlap(mine.x, mine.y, MINE_RADIUS, e.x, e.y, ENEMY_RADIUS))) {
            due.push(mine);
        }

        if (mine.age > MINE_PLACE_GRACE_SEC && hooks.playerTouchActive()
            && circlesOverlap(mine.x, mine.y, MINE_RADIUS, input.playerX, input.playerY, PLAYER_RADIUS)) {
            const burst: Explosion[] = [];
            explode(mines, field, mine, new Set(), 0, blastMultiplier, input, burst);
            if (hooks.onTouchBurst(burst)) return { aborted: true, explosions: [], playerHit: false };
        }
    }

    const visited = new Set<number>();
    const explosions: Explosion[] = [];
    for (const mine of due) {
        // one that already went off (a touched one, or in a chain) must not explode twice
        if (!mines.mines.includes(mine)) continue;
        explode(mines, field, mine, visited, 0, blastMultiplier, input, explosions);
    }
    return { aborted: false, explosions, playerHit: explosions.some((e) => e.hitsPlayer) };
}
