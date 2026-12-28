import {
    ENEMY_RADIUS, ENEMY_SPEED, FORMATION_SPACING, FORMATION_START_Y, GAME_HEIGHT, GAME_WIDTH,
    SPIRAL_ANGLE_STEP, SPIRAL_SHOT_COUNT, SPIRAL_SHOT_INTERVAL_SEC, TOUGH_ENEMY_HP
} from './constants';
import { getDifficultyParams, type BulletType, type DifficultyParams } from './difficulty';
import {
    advanceFormationTimer, calcDiagonalFormation, calcRowFormation, calcSiegeFormation, calcVFormation,
    pickFormationType, waveX, wavePhase, type FormationShip, type FormationType
} from './formation';
import { angleTo, angleToVec, calcNWayAngles } from './physics';
import {
    advanceStopper, isRushGone, isStopperGone, rushVelocity,
    soloKindOf, soloSpawnDue, soloSpawnX, toughSpawnDue, type SoloKind, type StopPhase
} from './soloEnemy';

// Enemies and enemy bullets, without any drawing: the Scene creates, moves and destroys its game
// objects by id from what a step reports. Randomness is injected, and the order and count of its
// calls are the same as when this lived in the Scene (docs/spec.md, 技術要件).

export type EnemyKind = 'formation' | SoloKind | 'tough';

export type EnemyState = {
    id: number;
    kind: EnemyKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    phase: StopPhase;     // used by stoppers only; every other enemy stays in 'descend'
    holdLeft: number;     // seconds left of the stop (stoppers only)
    fireTimer: number;
    bulletType: BulletType;
    /** Tough enemies only: blasts it can still take before it goes down (every other enemy has 1). */
    hp?: number;
    /** Wave-formation ships only: x follows baseX plus a sine of the seconds since the ship appeared. */
    wave?: { baseX: number; phase: number; age: number };
    /** A running spiral burst (only while it has shots left): shots left, seconds to the next one, its angle. */
    spiral?: { left: number; timer: number; angle: number };
};

export type BulletState = {
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    type: BulletType;
};

/**
 * What one step changed: the Scene turns it into game objects. Reused between steps (cleared at the start
 * of the next one). Removals by an explosion are not reported here: removeEnemiesAt / removeBulletsAt return their ids.
 */
export type FieldEvents = {
    spawnedEnemies: EnemyState[];
    spawnedBullets: BulletState[];
    removedEnemyIds: number[];
    removedBulletIds: number[];
};

export type FieldState = {
    enemies: EnemyState[];
    bullets: BulletState[];
    nextId: number;
    /** Starts past any interval, so the first formation spawns on the first step. */
    formationTimer: number;
    soloSpawnedCount: number;
    /** Tough enemy checks made so far (a check while one is alive is skipped, the count still goes up). */
    toughAttempts: number;
    events: FieldEvents;
};

export type StepInput = {
    dt: number;
    elapsedSec: number;
    /** The player's position after this frame's movement. */
    playerX: number;
    playerY: number;
    rand: () => number;
};

/**
 * Called right after each enemy has moved (and fired). Return true to stop the step there:
 * the enemies after it do not move or fire, and bullets do not move or get removed.
 */
export type EnemyMovedHook = (enemy: Readonly<EnemyState>) => boolean;

export type StepResult = { aborted: boolean; events: FieldEvents };

const FORMATION_CENTER_MARGIN = 80;
const FORMATION_GONE_MARGIN = 40;
const BULLET_GONE_MARGIN = 20;
const NWAY_TOTAL_ANGLE = Math.PI / 5;
const SPREAD_COUNT = 8;
const FAST_SPEED_MULTIPLIER = 2;
const FIRST_FIRE_BASE_SEC = 0.5;
const FIRST_FIRE_RANGE_SEC = 0.5;
const FIRE_JITTER_SEC = 0.3;
const STOP_FIRST_FIRE_RANGE_SEC = 0.3;

export function createFieldState(): FieldState {
    return {
        enemies: [],
        bullets: [],
        nextId: 0,
        formationTimer: Infinity,
        soloSpawnedCount: 0,
        toughAttempts: 0,
        events: { spawnedEnemies: [], spawnedBullets: [], removedEnemyIds: [], removedBulletIds: [] }
    };
}

function clearEvents(events: FieldEvents): void {
    events.spawnedEnemies.length = 0;
    events.spawnedBullets.length = 0;
    events.removedEnemyIds.length = 0;
    events.removedBulletIds.length = 0;
}

/** Same as Phaser.Math.Between(min, max) for integers: floor(r * (max - min + 1) + min). */
function betweenInt(r: number, min: number, max: number): number {
    return Math.floor(r * (max - min + 1) + min);
}

function addEnemy(state: FieldState, enemy: Omit<EnemyState, 'id'>): void {
    const added: EnemyState = { id: state.nextId, ...enemy };
    state.nextId += 1;
    state.enemies.push(added);
    state.events.spawnedEnemies.push(added);
}

function addBullet(state: FieldState, x: number, y: number, vx: number, vy: number, type: BulletType): void {
    const added: BulletState = { id: state.nextId, x, y, vx, vy, type };
    state.nextId += 1;
    state.bullets.push(added);
    state.events.spawnedBullets.push(added);
}

/** The ships of a formation of this shape. Draws the direction / first side of a diagonal / siege formation. */
function formationShips(
    shape: FormationType, count: number, centerX: number, rand: () => number
): { ships: FormationShip[]; waveBaseX?: number[] } {
    if (shape === 'diagonal') {
        const direction = rand() < 0.5 ? -1 : 1;
        return { ships: calcDiagonalFormation(count, centerX, FORMATION_START_Y, direction) };
    }
    if (shape === 'siege') return { ships: calcSiegeFormation(count, rand() < 0.5) };
    const plain = shape === 'v'
        ? calcVFormation(count, centerX, FORMATION_START_Y, FORMATION_SPACING)
        : calcRowFormation(count, centerX, FORMATION_START_Y, FORMATION_SPACING);
    const ships = plain.map((pos, i) => ({
        x: shape === 'wave' ? waveX(pos.x, wavePhase(i), 0) : pos.x, y: pos.y, vx: 0, vy: ENEMY_SPEED
    }));
    return { ships, waveBaseX: shape === 'wave' ? plain.map((pos) => pos.x) : undefined };
}

/**
 * Spawns a formation: random calls are the shape, then the center x, then the direction (diagonal) or
 * the first side (siege) if the shape has one, then one first-fire time per ship.
 */
function spawnFormation(state: FieldState, params: DifficultyParams, rand: () => number): void {
    const shape = pickFormationType(params.formationShapes, rand());
    const centerX = betweenInt(rand(), FORMATION_CENTER_MARGIN, GAME_WIDTH - FORMATION_CENTER_MARGIN);
    const { ships, waveBaseX } = formationShips(shape, params.formationSize, centerX, rand);
    const bulletType: BulletType = shape === 'v' ? 'aimed' : 'straight';
    ships.forEach((ship, i) => {
        addEnemy(state, {
            kind: 'formation',
            x: ship.x,
            y: ship.y,
            vx: ship.vx,
            vy: ship.vy,
            phase: 'descend',
            holdLeft: 0,
            fireTimer: FIRST_FIRE_BASE_SEC + rand() * FIRST_FIRE_RANGE_SEC,
            bulletType,
            // only wave ships carry the key, so the other shapes' enemies are exactly as before
            ...(waveBaseX ? { wave: { baseX: waveBaseX[i], phase: wavePhase(i), age: 0 } } : {})
        });
    });
}

/** Spawns a solo enemy above the top edge; the x takes one random call. */
function spawnSolo(state: FieldState, kind: SoloKind, input: StepInput): void {
    const x = soloSpawnX(input.rand());
    const y = -ENEMY_RADIUS;
    const v = kind === 'rush' ? rushVelocity(x, y, input.playerX, input.playerY) : { vx: 0, vy: 0 };
    addEnemy(state, { kind, x, y, vx: v.vx, vy: v.vy, phase: 'descend', holdLeft: 0, fireTimer: 0, bulletType: 'straight' });
}

/** Spawns a tough enemy above the top edge: it descends straight down and takes two blasts; one random call. */
function spawnTough(state: FieldState, input: StepInput): void {
    addEnemy(state, {
        kind: 'tough', x: soloSpawnX(input.rand()), y: -ENEMY_RADIUS, vx: 0, vy: ENEMY_SPEED,
        phase: 'descend', holdLeft: 0, fireTimer: 0, bulletType: 'straight', hp: TOUGH_ENEMY_HP
    });
}

/** The velocity of each bullet one shot of this kind makes (all start at the shooter). No random calls. */
export function shotVelocities(
    type: BulletType, x: number, y: number, playerX: number, playerY: number, speed: number
): { vx: number; vy: number }[] {
    if (type === 'straight') return [{ vx: 0, vy: speed }];
    if (type === 'fast') return [{ vx: 0, vy: speed * FAST_SPEED_MULTIPLIER }];
    if (type === 'aimed' || type === 'spiral') {
        const v = angleToVec(angleTo(x, y, playerX, playerY));
        return [{ vx: v.x * speed, vy: v.y * speed }];
    }
    const angles = type === 'spread8'
        ? Array.from({ length: SPREAD_COUNT }, (_, i) => (i / SPREAD_COUNT) * Math.PI * 2)
        : calcNWayAngles(angleTo(x, y, playerX, playerY), type === 'nway3' ? 3 : 5, NWAY_TOTAL_ANGLE);
    return angles.map((a) => {
        const v = angleToVec(a);
        return { vx: v.x * speed, vy: v.y * speed };
    });
}

/** Counts the fire timer down; once it runs out, picks the next interval, then the bullet type, and shoots. */
function updateEnemyFire(state: FieldState, enemy: EnemyState, params: DifficultyParams, input: StepInput): void {
    enemy.fireTimer -= input.dt;
    if (enemy.fireTimer > 0) return;
    enemy.fireTimer = params.fireIntervalSec + input.rand() * FIRE_JITTER_SEC;
    const types = params.bulletTypes;
    enemy.bulletType = types[Math.floor(input.rand() * types.length)];
    for (const v of shotVelocities(enemy.bulletType, enemy.x, enemy.y, input.playerX, input.playerY, params.bulletSpeed)) {
        addBullet(state, enemy.x, enemy.y, v.vx, v.vy, enemy.bulletType);
    }
    if (enemy.bulletType === 'spiral') {
        enemy.spiral = {
            left: SPIRAL_SHOT_COUNT - 1,
            timer: SPIRAL_SHOT_INTERVAL_SEC,
            angle: angleTo(enemy.x, enemy.y, input.playerX, input.playerY) + SPIRAL_ANGLE_STEP
        };
    }
}

/** Runs a spiral burst: one shot each time its timer runs out, from the enemy's current position. No random calls. */
function advanceSpiral(state: FieldState, enemy: EnemyState, params: DifficultyParams, dt: number): void {
    const burst = enemy.spiral;
    if (!burst) return;
    burst.timer -= dt;
    if (burst.timer > 0) return;
    const v = angleToVec(burst.angle);
    addBullet(state, enemy.x, enemy.y, v.x * params.bulletSpeed, v.y * params.bulletSpeed, 'spiral');
    burst.left -= 1;
    burst.timer += SPIRAL_SHOT_INTERVAL_SEC;
    burst.angle += SPIRAL_ANGLE_STEP;
    if (burst.left <= 0) delete enemy.spiral;
}

function isEnemyGone(enemy: EnemyState): boolean {
    if (enemy.kind === 'rush') return isRushGone(enemy.x, enemy.y);
    if (enemy.kind === 'stop') return isStopperGone(enemy);
    return enemy.y > GAME_HEIGHT + FORMATION_GONE_MARGIN;
}

function isBulletGone(b: BulletState): boolean {
    return b.x < -BULLET_GONE_MARGIN || b.x > GAME_WIDTH + BULLET_GONE_MARGIN
        || b.y < -BULLET_GONE_MARGIN || b.y > GAME_HEIGHT + BULLET_GONE_MARGIN;
}

/**
 * One frame of enemies and bullets, in the order: spawn a formation, spawn a solo enemy, move and fire
 * each enemy (in list order), remove the enemies that left, move the bullets, remove the bullets that left.
 * The returned events are reused: read them before the next step.
 */
export function stepField(state: FieldState, input: StepInput, onEnemyMoved?: EnemyMovedHook): StepResult {
    const { dt, elapsedSec, rand } = input;
    const events = state.events;
    clearEvents(events);
    const params = getDifficultyParams(elapsedSec);

    const formation = advanceFormationTimer(state.formationTimer, dt, params.formationIntervalSec);
    state.formationTimer = formation.timer;
    if (formation.spawn) spawnFormation(state, params, rand);

    if (soloSpawnDue(elapsedSec, state.soloSpawnedCount)) {
        spawnSolo(state, soloKindOf(state.soloSpawnedCount), input);
        state.soloSpawnedCount += 1;
    }

    if (toughSpawnDue(elapsedSec, state.toughAttempts)) {
        state.toughAttempts += 1;
        if (!state.enemies.some((e) => e.kind === 'tough')) spawnTough(state, input);
    }

    for (const enemy of state.enemies) {
        if (enemy.kind === 'stop') {
            // the first shot comes 0 to 0.3 s after the stop starts; a stopper shoots only while it holds
            if (advanceStopper(enemy, dt)) enemy.fireTimer = rand() * STOP_FIRST_FIRE_RANGE_SEC;
            advanceSpiral(state, enemy, params, dt);
            if (enemy.phase === 'hold') updateEnemyFire(state, enemy, params, input);
        } else {
            if (enemy.wave) {
                enemy.wave.age += dt;
                enemy.x = waveX(enemy.wave.baseX, enemy.wave.phase, enemy.wave.age);
            } else {
                enemy.x += enemy.vx * dt;
            }
            enemy.y += enemy.vy * dt;
            advanceSpiral(state, enemy, params, dt);
            if (enemy.kind === 'formation') updateEnemyFire(state, enemy, params, input);
        }
        if (onEnemyMoved?.(enemy)) return { aborted: true, events };
    }
    state.enemies = state.enemies.filter((e) => {
        if (!isEnemyGone(e)) return true;
        events.removedEnemyIds.push(e.id);
        return false;
    });

    for (const b of state.bullets) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
    }
    state.bullets = state.bullets.filter((b) => {
        if (!isBulletGone(b)) return true;
        events.removedBulletIds.push(b.id);
        return false;
    });
    return { aborted: false, events };
}

/** Removes the enemies at these indices (an explosion's victims); the others keep their order. Returns the removed ids. */
export function removeEnemiesAt(state: FieldState, indices: readonly number[]): number[] {
    const drop = new Set(indices);
    const removed: number[] = [];
    state.enemies = state.enemies.filter((e, i) => {
        if (!drop.has(i)) return true;
        removed.push(e.id);
        return false;
    });
    return removed;
}

/** Removes the bullets at these indices (an explosion's victims); the others keep their order. Returns the removed ids. */
export function removeBulletsAt(state: FieldState, indices: readonly number[]): number[] {
    const drop = new Set(indices);
    const removed: number[] = [];
    state.bullets = state.bullets.filter((b, i) => {
        if (!drop.has(i)) return true;
        removed.push(b.id);
        return false;
    });
    return removed;
}
