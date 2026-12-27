// Enemy formation: layout per wave, sideways movement, and who shoots.
import {
    BALL_RADIUS,
    BOSS_HP,
    ENEMY_BALL_SPEED,
    ENEMY_BALL_SPREAD,
    ENEMY_COLS,
    ENEMY_GAP,
    ENEMY_HEIGHT,
    ENEMY_KINDS,
    ENEMY_ROWS_BASE,
    ENEMY_ROWS_EVERY_WAVES,
    ENEMY_ROWS_MAX,
    ENEMY_WIDTH,
    FIRE_INTERVAL_BASE,
    FIRE_INTERVAL_DECAY,
    FIRE_INTERVAL_MIN,
    FORMATION_SPEED,
    FORMATION_SPEEDUP,
    FORMATION_TOP,
    FORMATION_TURNS_TO_INVADE,
    FIELD_LEFT,
    FIELD_RIGHT,
    GHOST_ALPHA_FROM,
    GHOST_ALPHA_TO,
    PADDLE_HEIGHT,
    RESPAWN_WARN,
    SNIPER_MAX_ANGLE,
    SNIPER_SHOT_SPEED,
    SNIPER_SPREAD,
    WAVE_MIX,
} from '../params';
import type { Rect } from './physics';

export type EnemyKind = keyof typeof ENEMY_KINDS | 'boss';

export type FormationShape = 'rectangle' | 'v' | 'checker' | 'wall';

/** The shapes in order, one per wave, repeating every 4 waves (wave 1 is the rectangle). */
export const FORMATION_SHAPES: readonly FormationShape[] = ['rectangle', 'v', 'checker', 'wall'];

export interface Enemy {
    id: number;
    col: number;
    /** Row from the top (0 is the top row). */
    row: number;
    kind: EnemyKind;
    /** Hits left; set only on enemies that take more than one (the boss and tough ones). */
    hp?: number;
    /** Center x when the formation offset is 0. */
    baseX: number;
    rect: Rect;
}

/** A small fry that was shot down and waits to return to its cell. */
export interface Fallen {
    /** The enemy itself; its rect keeps following the formation while it is down. */
    enemy: Enemy;
    /** Seconds left; 0 or less means it returns as soon as the cell is free. */
    timer: number;
}

export interface Formation {
    fallen: Fallen[];
    enemies: Enemy[];
    offsetX: number;
    dir: 1 | -1;
    /** How many enemies the formation started with (its speed rises as they fall). */
    total: number;
    /** How far the whole formation drops on every turn at a wall. */
    drop: number;
}

/** Floating-point slack when comparing positions with the danger line or a wall. */
const EPSILON = 0.001;

export function rowsForWave(wave: number): number {
    const extra = Math.floor((wave - 1) / ENEMY_ROWS_EVERY_WAVES);
    return Math.min(ENEMY_ROWS_BASE + extra, ENEMY_ROWS_MAX);
}

export function shapeForWave(wave: number): FormationShape {
    const n = FORMATION_SHAPES.length;
    return FORMATION_SHAPES[(((wave - 1) % n) + n) % n];
}

/** Whether the shape puts an enemy in this grid cell (row 0 is the top, column 0 the left). */
function inShape(shape: FormationShape, row: number, col: number, rows: number): boolean {
    switch (shape) {
        case 'rectangle':
            return true;
        case 'v': {
            // Wide at the top, narrowing to the middle columns (2 and 3) at the bottom.
            const shrink = Math.min(2, Math.ceil((row * 2) / Math.max(1, rows - 1)));
            return col >= shrink && col <= ENEMY_COLS - 1 - shrink;
        }
        case 'checker':
            // 2-column blocks, alternating by row: the top row is columns 2 and 3 (the boss cells).
            return (Math.floor(col / 2) + row) % 2 === 1;
        case 'wall':
            // A wall with vertical gaps in columns 1 and 4 (each 84 px wide).
            return col !== 1 && col !== 4;
    }
}

export function fireInterval(wave: number): number {
    return Math.max(FIRE_INTERVAL_BASE * Math.pow(FIRE_INTERVAL_DECAY, wave - 1), FIRE_INTERVAL_MIN);
}

/** Horizontal speed: FORMATION_SPEED with everyone alive, rising towards (1 + FORMATION_SPEEDUP) x. */
export function formationSpeed(alive: number, total: number): number {
    if (total <= 0) return FORMATION_SPEED; // an empty formation never moves; guard the division anyway
    return FORMATION_SPEED * (1 + FORMATION_SPEEDUP * (1 - alive / total));
}

/** Bottom edge of a formation of `rows` rows where it spawns (the lowest row's bottom). */
export function formationBottom(rows: number): number {
    return FORMATION_TOP + rows * ENEMY_HEIGHT + (rows - 1) * ENEMY_GAP;
}

/** Drop per turn so an untouched formation reaches the danger line on turn FORMATION_TURNS_TO_INVADE. */
export function formationDrop(rows: number, dangerY: number): number {
    return (dangerY - formationBottom(rows)) / FORMATION_TURNS_TO_INVADE;
}

/** Whether the lowest living enemy's bottom has reached the danger line at dangerY. */
export function reachedDanger(f: Formation, dangerY: number): boolean {
    for (const e of f.enemies) {
        if (e.rect.y + e.rect.h / 2 >= dangerY - EPSILON) return true;
    }
    return false;
}

/** The boss's column for r in [0, 1): one of the two middle columns. */
export function bossColumn(r: number): number {
    return ENEMY_COLS / 2 - (r < 0.5 ? 1 : 0);
}

/** The row of WAVE_MIX that applies to `wave`. */
export function mixForWave(wave: number): (typeof WAVE_MIX)[number] {
    let mix: (typeof WAVE_MIX)[number] = WAVE_MIX[0];
    for (const row of WAVE_MIX) if (row.wave <= wave) mix = row;
    return mix;
}

/** Turns randomly picked small fry into the wave's tough and sniper enemies (one draw per pick). */
function mixKinds(enemies: Enemy[], wave: number, rng: () => number): void {
    const pool = enemies.filter((e) => e.kind !== 'boss');
    const mix = mixForWave(wave);
    const tough = Math.round(mix.tough * pool.length);
    const picks = tough + Math.round(mix.sniper * pool.length);
    for (let i = 0; i < picks; i++) {
        const j = i + Math.floor(rng() * (pool.length - i)); // partial Fisher-Yates
        [pool[i], pool[j]] = [pool[j], pool[i]];
        setKind(pool[i], i < tough ? 'tough' : 'sniper');
    }
}

function setKind(e: Enemy, kind: keyof typeof ENEMY_KINDS): void {
    e.kind = kind;
    restoreHits(e);
}

/** Gives a small fry that takes several hits all of them again. */
export function restoreHits(e: Enemy): void {
    if (e.kind === 'boss') return;
    const { hits } = ENEMY_KINDS[e.kind];
    if (hits > 1) e.hp = hits;
}

/**
 * A new, horizontally centered formation moving right; ids start at firstId. The top-row enemy of column
 * `bossCol` (if given) is the boss. `rng` (if given) places the wave's other enemy kinds.
 */
export function createFormation(wave: number, firstId: number, dangerY: number, bossCol?: number, rng?: () => number): Formation {
    const rows = rowsForWave(wave);
    const shape = shapeForWave(wave);
    const totalW = ENEMY_COLS * ENEMY_WIDTH + (ENEMY_COLS - 1) * ENEMY_GAP;
    const left = (FIELD_LEFT + FIELD_RIGHT - totalW) / 2; // centred between the walls
    const enemies: Enemy[] = [];
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < ENEMY_COLS; col++) {
            if (!inShape(shape, row, col, rows)) continue;
            const x = left + col * (ENEMY_WIDTH + ENEMY_GAP) + ENEMY_WIDTH / 2;
            const y = FORMATION_TOP + row * (ENEMY_HEIGHT + ENEMY_GAP) + ENEMY_HEIGHT / 2;
            const e: Enemy = { id: firstId + enemies.length, col, row, kind: 'normal', baseX: x, rect: { x, y, w: ENEMY_WIDTH, h: ENEMY_HEIGHT } };
            if (row === 0 && col === bossCol) {
                e.kind = 'boss';
                e.hp = BOSS_HP;
            }
            enemies.push(e);
        }
    }
    if (rng) mixKinds(enemies, wave, rng);
    return { enemies, fallen: [], offsetX: 0, dir: 1, total: enemies.length, drop: formationDrop(rows, dangerY) };
}

/**
 * Moves the formation sideways (faster as it empties); when a living enemy crosses a wall's inner face it
 * takes back the overshoot, turns around and drops by `drop`.
 */
export function moveFormation(f: Formation, dt: number): void {
    if (f.enemies.length === 0) return;
    f.offsetX += f.dir * formationSpeed(f.enemies.length, f.total) * dt;
    let minBase = Infinity;
    let maxBase = -Infinity;
    for (const e of f.enemies) {
        minBase = Math.min(minBase, e.baseX);
        maxBase = Math.max(maxBase, e.baseX);
    }
    const leftEdge = minBase + f.offsetX - ENEMY_WIDTH / 2;
    const rightEdge = maxBase + f.offsetX + ENEMY_WIDTH / 2;
    let turned = false;
    if (leftEdge < FIELD_LEFT) {
        f.offsetX += FIELD_LEFT - leftEdge;
        f.dir = 1;
        turned = true;
    } else if (rightEdge > FIELD_RIGHT) {
        f.offsetX -= rightEdge - FIELD_RIGHT;
        f.dir = -1;
        turned = true;
    }
    for (const e of f.enemies) follow(f, e, turned);
    // Empty cells move too, so a returning enemy lands level with its row. They never turn the formation.
    for (const { enemy } of f.fallen) follow(f, enemy, turned);
}

function follow(f: Formation, e: Enemy, turned: boolean): void {
    e.rect.x = e.baseX + f.offsetX;
    if (turned) e.rect.y += f.drop;
}

/** Whether the enemy's cell is within the side walls. */
export function insideWalls(e: Enemy): boolean {
    const half = e.rect.w / 2;
    return e.rect.x - half >= FIELD_LEFT - EPSILON && e.rect.x + half <= FIELD_RIGHT + EPSILON;
}

/** Opacity of the ghost that announces a return, or 0 while it is too early to show. */
export function ghostAlpha(timer: number): number {
    if (timer >= RESPAWN_WARN) return 0;
    const near = 1 - Math.max(0, timer) / RESPAWN_WARN;
    return GHOST_ALPHA_FROM + (GHOST_ALPHA_TO - GHOST_ALPHA_FROM) * near;
}

/**
 * Who may shoot: the lowest living small fry of each column that still has one and every sniper, ordered left to
 * right, then top to bottom (the boss never shoots).
 */
export function shooters(enemies: readonly Enemy[]): Enemy[] {
    const lowest: (Enemy | undefined)[] = [];
    for (const e of enemies) {
        if (e.kind === 'boss') continue;
        const cur = lowest[e.col];
        if (!cur || e.rect.y > cur.rect.y) lowest[e.col] = e;
    }
    return enemies
        .filter((e) => e.kind !== 'boss' && (e.kind === 'sniper' || lowest[e.col] === e))
        .sort((a, b) => a.col - b.col || a.row - b.row);
}

/** Picks one shooter with r in [0, 1); undefined when there is none. */
export function pickShooter(enemies: readonly Enemy[], r: number): Enemy | undefined {
    const list = shooters(enemies);
    if (list.length === 0) return undefined;
    return list[Math.min(Math.floor(r * list.length), list.length - 1)];
}

/** Initial velocity of an enemy shot; r in [0, 1) tilts it from straight down (positive = right). */
export function enemyShotVelocity(r: number): { vx: number; vy: number } {
    const a = ((2 * r - 1) * ENEMY_BALL_SPREAD * Math.PI) / 180;
    return { vx: Math.sin(a) * ENEMY_BALL_SPEED, vy: Math.cos(a) * ENEMY_BALL_SPEED };
}

/**
 * Initial velocity of a sniper's shot from (x, y): towards where the paddle would catch it, scattered by r in
 * [0, 1) and no flatter than SNIPER_MAX_ANGLE from straight down.
 */
export function aimedShotVelocity(x: number, y: number, paddleX: number, paddleY: number, r: number): { vx: number; vy: number } {
    const aim = Math.atan2(paddleX - x, paddleY - PADDLE_HEIGHT / 2 - BALL_RADIUS - y);
    const max = (SNIPER_MAX_ANGLE * Math.PI) / 180;
    const a = Math.max(-max, Math.min(max, aim + ((2 * r - 1) * SNIPER_SPREAD * Math.PI) / 180));
    return { vx: Math.sin(a) * SNIPER_SHOT_SPEED, vy: Math.cos(a) * SNIPER_SHOT_SPEED };
}
