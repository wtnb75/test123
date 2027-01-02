import {
    BOSS_LIFE_COST,
    CELL,
    COINS_START,
    DT_MAX,
    SPEED_RATE,
    ENEMY_SPEED,
    LIVES_START,
    SELL_RATE,
    SHOT_FLASH,
    SLOW_RANGE,
    SLOW_RATE,
    SLOW_TOWER_COST,
    SPAWN_INTERVAL,
    SPLASH_DAMAGE_BY_LEVEL,
    SPLASH_FLASH,
    SPLASH_INTERVAL_BY_LEVEL,
    SPLASH_RADIUS_BY_LEVEL,
    SPLASH_RANGE_BY_LEVEL,
    SPLASH_TOWER_COST,
    SPLASH_UPGRADE_COSTS,
    SWAMP_SPEED_RATE,
    TIME_EPS,
    TURRET_COST,
    TURRET_DAMAGE_BY_LEVEL,
    TURRET_INTERVAL_BY_LEVEL,
    TURRET_RANGE_BY_LEVEL,
    TURRET_UPGRADE_COSTS,
    UPGRADE_MAX_LEVEL,
    WALL_COST,
    WAVE_BONUS,
    WAVE_MAX
} from './config';
import {
    type Board,
    type CellKind,
    type CellPos,
    createBoard,
    type Ends,
    findPath,
    getCell,
    getTerrain,
    getTowerLevel,
    hasPath,
    isGoal,
    isStart,
    setCell,
    setTowerLevel,
    type Terrain
} from './board';
import { cellCenterX, cellCenterY, type Tool } from './layout';
import { createFlightRoute, type FlightRoute, routePoint } from './flight';
import { enemyHp, type EnemyKind, enemyKind, killReward, kindSpeedRate, waveSpawnTotal } from './wave';

export type Phase = 'build' | 'wave' | 'cleared' | 'gameover';

/** The two towers that can be upgraded. */
export type TowerKind = 'turret' | 'splash';

/** Why a placement or upgrade was refused: three reasons, each with its own visual cue. */
export type Failure = 'ends' | 'coins' | 'blocked';
export const FAILURE_ENDS: Failure = 'ends';
export const FAILURE_NO_COINS: Failure = 'coins';
export const FAILURE_BLOCKED: Failure = 'blocked';

/** Where the cue for a failure is drawn, so the three reasons never look alike. */
export type FailureTarget = 'cell' | 'coins' | 'path';

export interface FailureCue {
    kind: Failure;
    target: FailureTarget;
    /** The tapped S or G cell for `ends`; null otherwise. */
    cell: CellPos | null;
    /** The current shortest path without S and G for `blocked`; empty otherwise. */
    path: CellPos[];
}

const FAILURE_TARGET: Readonly<Record<Failure, FailureTarget>> = {
    ends: 'cell',
    coins: 'coins',
    blocked: 'path'
};

/** The visual signal for the current failure, or null when the last action did not fail. */
export function failureCue(state: GameState): FailureCue | null {
    if (state.failure === null) return null;
    const kind = state.failure;
    return {
        kind,
        target: FAILURE_TARGET[kind],
        cell: kind === 'ends' ? state.failureCell : null,
        path: kind === 'blocked' ? state.path.filter((p) => !isStart(state.board, p.col, p.row) && !isGoal(state.board, p.col, p.row)) : []
    };
}

export function isTowerKind(kind: CellKind): kind is TowerKind {
    return kind === 'turret' || kind === 'splash';
}

/** The cost to upgrade a tower to its next level, or null at the maximum level. */
export function upgradeCost(kind: TowerKind, level: number): number | null {
    if (level >= UPGRADE_MAX_LEVEL) return null;
    return (kind === 'turret' ? TURRET_UPGRADE_COSTS : SPLASH_UPGRADE_COSTS)[level - 1];
}

/** The current range of a tower at `level` (px). */
export function towerRange(kind: TowerKind, level: number): number {
    return (kind === 'turret' ? TURRET_RANGE_BY_LEVEL : SPLASH_RANGE_BY_LEVEL)[level - 1];
}

export interface Enemy {
    id: number;
    hp: number;
    maxHp: number;
    /** Fixed at spawn; an enemy without a kind is a normal one. */
    kind?: EnemyKind;
    /** Distance walked along the path in px; for a flyer, the distance flown along the flight route. */
    traveled: number;
    x: number;
    y: number;
    /** Whether the enemy was inside a slow tower's range at the start of the last frame it moved in. */
    slowed?: boolean;
}

/** A turret (`splash` false) or a splash tower (`splash` true); both act in the same row-major order. */
export interface Turret {
    x: number;
    y: number;
    splash: boolean;
    /** Upgrade level (1..UPGRADE_MAX_LEVEL); absent means level 1 (test helpers build bare records). */
    level?: number;
    /**
     * Seconds of charge; a shot spends the interval and keeps the overshoot.
     * Can dip below 0 by at most TIME_EPS right after a shot because of the firing tolerance.
     */
    charge: number;
    /** Remaining seconds to draw the last shot's line (or the splash ring). */
    flash: number;
    targetX: number;
    targetY: number;
}

/** Centre of a slow tower; its range is SLOW_RANGE. Fixed while a wave runs. */
export interface SlowTower {
    x: number;
    y: number;
}

/** What happened during the last update, for the Scene's effects. Arrays are reused between frames. */
export interface FrameEvents {
    killX: number[];
    killY: number[];
    /** Coins each kill paid, parallel to killX/killY (the boss pays more). */
    killReward: number[];
    /** Enemies that reached G this frame (the boss counts once, however many lives it costs). */
    leaks: number;
}

export interface GameState {
    phase: Phase;
    wave: number;
    lives: number;
    coins: number;
    /** Every kill, bosses included. */
    kills: number;
    /** Kills that were the boss (a subset of `kills`). */
    bossKills: number;
    tool: Tool;
    /** Why the last action failed; null after a success or a clearing action. */
    failure: Failure | null;
    /** The S or G cell tapped in the last `ends` failure, for its cue. */
    failureCell: CellPos | null;
    board: Board;
    /** The tower whose upgrade panel is open in the build phase, or null. */
    selected: CellPos | null;
    /** Current shortest path: a live preview during build, fixed during a wave. */
    path: CellPos[];
    pathX: number[];
    pathY: number[];
    /** The straight line flyers follow from S to G; fixed for the whole game. */
    route: FlightRoute;
    enemies: Enemy[];
    turrets: Turret[];
    slows: SlowTower[];
    /** Wave speed: 1 or `SPEED_RATE`. Always 1 outside a wave. */
    speed: number;
    spawnClock: number;
    spawned: number;
    nextEnemyId: number;
    events: FrameEvents;
}

export type TapResult = 'placed' | 'sold' | 'selected' | 'upgraded' | 'failed' | 'ignored';

const COST: Readonly<Record<Exclude<CellKind, 'empty'>, number>> = {
    wall: WALL_COST,
    turret: TURRET_COST,
    slow: SLOW_TOWER_COST,
    splash: SPLASH_TOWER_COST
};

/**
 * A new game; without `terrain` the board is all plain (the terrain-less board the unit tests use). Without `ends`, S
 * and G are in the middle column.
 */
export function createGame(terrain?: readonly Terrain[], ends?: Ends): GameState {
    const board = createBoard(undefined, undefined, terrain, ends);
    const state: GameState = {
        phase: 'build',
        wave: 1,
        lives: LIVES_START,
        coins: COINS_START,
        kills: 0,
        bossKills: 0,
        tool: 'wall',
        failure: null,
        failureCell: null,
        board,
        selected: null,
        path: [],
        pathX: [],
        pathY: [],
        route: createFlightRoute(board.start, board.goal),
        enemies: [],
        turrets: [],
        slows: [],
        speed: 1,
        spawnClock: 0,
        spawned: 0,
        nextEnemyId: 0,
        events: { killX: [], killY: [], killReward: [], leaks: 0 }
    };
    refreshPath(state);
    return state;
}

function refreshPath(state: GameState): void {
    // Placement never allows a blocked board, so a path always exists here.
    state.path = findPath(state.board) ?? [];
    state.pathX = state.path.map((p) => cellCenterX(p.col));
    state.pathY = state.path.map((p) => cellCenterY(p.row));
}

function clearFailure(state: GameState): void {
    state.failure = null;
    state.failureCell = null;
}

export function selectTool(state: GameState, tool: Tool): void {
    state.tool = tool;
    state.selected = null;
    clearFailure(state);
}

export function tapCell(state: GameState, col: number, row: number): TapResult {
    if (state.phase !== 'build') return 'ignored';
    if (state.tool === 'sell') return sellAt(state, col, row);
    if (isTowerKind(getCell(state.board, col, row))) {
        state.selected = { col, row };
        clearFailure(state);
        return 'selected';
    }
    state.selected = null;
    return placeAt(state, state.tool, col, row);
}

/** Closes the tower panel (the close button). */
export function closeTowerPanel(state: GameState): void {
    state.selected = null;
    clearFailure(state);
}

/** Upgrades the selected turret or splash tower one level, paying its cost. */
export function upgradeSelected(state: GameState): TapResult {
    if (state.phase !== 'build' || state.selected === null) return 'ignored';
    const { col, row } = state.selected;
    const kind = getCell(state.board, col, row);
    if (!isTowerKind(kind)) return 'ignored';
    const level = getTowerLevel(state.board, col, row);
    const cost = upgradeCost(kind, level);
    if (cost === null) return 'ignored';
    if (state.coins < cost) return fail(state, FAILURE_NO_COINS);
    state.coins -= cost;
    setTowerLevel(state.board, col, row, level + 1);
    clearFailure(state);
    return 'upgraded';
}

function fail(state: GameState, failure: Failure, cell: CellPos | null = null): TapResult {
    state.failure = failure;
    state.failureCell = cell;
    return 'failed';
}

function placeAt(state: GameState, kind: Exclude<CellKind, 'empty'>, col: number, row: number): TapResult {
    const { board } = state;
    if (isStart(board, col, row) || isGoal(board, col, row)) return fail(state, FAILURE_ENDS, { col, row });
    if (getCell(board, col, row) !== 'empty' || getTerrain(board, col, row) === 'rock') return 'ignored';
    if (state.coins < COST[kind]) return fail(state, FAILURE_NO_COINS);
    setCell(board, col, row, kind);
    if (!hasPath(board)) {
        setCell(board, col, row, 'empty');
        return fail(state, FAILURE_BLOCKED);
    }
    state.coins -= COST[kind];
    clearFailure(state);
    refreshPath(state);
    return 'placed';
}

/** The upgrade costs already paid for a building at `level` (walls and slow towers never paid any). */
function upgradeSpent(kind: Exclude<CellKind, 'empty'>, level: number): number {
    if (!isTowerKind(kind)) return 0;
    const costs = kind === 'turret' ? TURRET_UPGRADE_COSTS : SPLASH_UPGRADE_COSTS;
    let total = 0;
    for (let i = 0; i < level - 1; i++) total += costs[i];
    return total;
}

function sellAt(state: GameState, col: number, row: number): TapResult {
    const kind = getCell(state.board, col, row);
    if (kind === 'empty') return 'ignored';
    const level = getTowerLevel(state.board, col, row);
    setCell(state.board, col, row, 'empty');
    state.coins += Math.floor((COST[kind] + upgradeSpent(kind, level)) * SELL_RATE);
    clearFailure(state);
    refreshPath(state);
    return 'sold';
}

/** Switches to the wave phase; spawning and movement begin on the next update. */
export function startWave(state: GameState): boolean {
    if (state.phase !== 'build') return false;
    refreshPath(state);
    state.phase = 'wave';
    clearFailure(state);
    state.selected = null;
    state.enemies.length = 0;
    state.speed = 1;
    state.spawnClock = 0;
    state.spawned = 0;
    state.turrets = buildTurrets(state.board);
    state.slows = buildSlowTowers(state.board);
    return true;
}

function buildTurrets(board: Board): Turret[] {
    const turrets: Turret[] = [];
    // Row-major order is also the order turrets and splash towers act in each frame.
    for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) {
            const kind = getCell(board, col, row);
            if (!isTowerKind(kind)) continue;
            const x = cellCenterX(col);
            const y = cellCenterY(row);
            const splash = kind === 'splash';
            const level = getTowerLevel(board, col, row);
            turrets.push({ x, y, splash, level, charge: intervalOf(splash, level), flash: 0, targetX: x, targetY: y });
        }
    }
    return turrets;
}

function buildSlowTowers(board: Board): SlowTower[] {
    const towers: SlowTower[] = [];
    for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) {
            if (getCell(board, col, row) === 'slow') towers.push({ x: cellCenterX(col), y: cellCenterY(row) });
        }
    }
    return towers;
}

function intervalOf(splash: boolean, level: number): number {
    return (splash ? SPLASH_INTERVAL_BY_LEVEL : TURRET_INTERVAL_BY_LEVEL)[level - 1];
}

function rangeOf(splash: boolean, level: number): number {
    return towerRange(splash ? 'splash' : 'turret', level);
}

function damageOf(splash: boolean, level: number): number {
    return (splash ? SPLASH_DAMAGE_BY_LEVEL : TURRET_DAMAGE_BY_LEVEL)[level - 1];
}

function splashRadiusOf(level: number): number {
    return SPLASH_RADIUS_BY_LEVEL[level - 1];
}

function pathLength(state: GameState): number {
    return (state.path.length - 1) * CELL;
}

/**
 * How fast an enemy at `traveled` px walks, as a share of ENEMY_SPEED: it is in path cell k while traveled is in
 * [k * CELL - CELL / 2, k * CELL + CELL / 2), and slow while that cell is a swamp.
 */
export function speedFactor(state: GameState, traveled: number): number {
    const k = Math.min(state.path.length - 1, Math.floor((traveled + CELL / 2) / CELL));
    const { col, row } = state.path[k];
    return getTerrain(state.board, col, row) === 'swamp' ? SWAMP_SPEED_RATE : 1;
}

/** Whether a point lies within SLOW_RANGE (boundary included) of any slow tower. */
export function isSlowed(state: GameState, x: number, y: number): boolean {
    const range2 = SLOW_RANGE * SLOW_RANGE;
    for (const tower of state.slows) {
        const dx = x - tower.x;
        const dy = y - tower.y;
        if (dx * dx + dy * dy <= range2) return true;
    }
    return false;
}

/** Only called for enemies still short of G, so `seg + 1` is always a valid path index. */
function placeOnPath(state: GameState, enemy: Enemy): void {
    const seg = Math.floor(enemy.traveled / CELL);
    const t = (enemy.traveled - seg * CELL) / CELL;
    enemy.x = state.pathX[seg] + (state.pathX[seg + 1] - state.pathX[seg]) * t;
    enemy.y = state.pathY[seg] + (state.pathY[seg + 1] - state.pathY[seg]) * t;
}

function spawnDue(state: GameState, total: number): void {
    while (state.spawned < total && state.spawnClock + TIME_EPS >= state.spawned * SPAWN_INTERVAL) {
        const x = state.pathX[0];
        const y = state.pathY[0];
        const kind = enemyKind(state.wave, state.spawned);
        const hp = enemyHp(state.wave, kind);
        state.enemies.push({
            id: state.nextEnemyId++,
            hp,
            maxHp: hp,
            kind,
            traveled: 0,
            x,
            y,
            slowed: isSlowed(state, x, y)
        });
        state.spawned++;
    }
}

function moveEnemies(state: GameState, dt: number, skipFrom: number): void {
    const goalAt = pathLength(state);
    const enemies = state.enemies;
    let w = 0;
    for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        // Enemies spawned this frame stay on the start cell.
        if (i < skipFrom) {
            const flying = e.kind === 'flyer';
            // x and y still hold the position at the start of this frame: a slow tower looks at that one.
            e.slowed = isSlowed(state, e.x, e.y);
            // A flyer ignores the swamp. Left-associative, so a normal enemy (kind rate 1) moves bit-for-bit as before.
            const terrainRate = flying ? 1 : speedFactor(state, e.traveled);
            e.traveled += ENEMY_SPEED * kindSpeedRate(e.kind) * terrainRate * (e.slowed ? SLOW_RATE : 1) * dt;
            if (e.traveled >= (flying ? state.route.len : goalAt)) {
                state.lives = Math.max(0, state.lives - (e.kind === 'boss' ? BOSS_LIFE_COST : 1));
                state.events.leaks++;
                continue;
            }
            if (flying) {
                routePoint(state.route, e.traveled, e);
            } else {
                placeOnPath(state, e);
            }
        }
        enemies[w++] = e;
    }
    enemies.length = w;
}

/** Distance an enemy still has to cover to reach G, in px (a flyer along the route, the others along the path). */
function remainingTo(state: GameState, e: Enemy, pathLen: number): number {
    return (e.kind === 'flyer' ? state.route.len : pathLen) - e.traveled;
}

/**
 * Whether `a` is closer to G than `b`. Two walkers (or two flyers) share a line, so the one that went further wins
 * exactly; different lines are compared by the remaining distance in px.
 */
function isCloser(state: GameState, a: Enemy, b: Enemy, pathLen: number): boolean {
    if ((a.kind === 'flyer') === (b.kind === 'flyer')) return a.traveled > b.traveled;
    return remainingTo(state, a, pathLen) < remainingTo(state, b, pathLen);
}

/** The living enemy in range that is closest to G; ties keep the older one. */
function pickTarget(state: GameState, t: Turret, range2: number): Enemy | null {
    const pathLen = pathLength(state);
    let target: Enemy | null = null;
    for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - t.x;
        const dy = e.y - t.y;
        if (dx * dx + dy * dy > range2) continue;
        // Enemies are stored in spawn order, so a strict comparison keeps the older one on ties.
        if (target === null || isCloser(state, e, target, pathLen)) target = e;
    }
    return target;
}

/** Damages every living enemy within the level's splash radius of the impact point, the target included. */
function splashAt(state: GameState, x: number, y: number, level: number): void {
    const radius = splashRadiusOf(level);
    const radius2 = radius * radius;
    const damage = damageOf(true, level);
    for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - x;
        const dy = e.y - y;
        if (dx * dx + dy * dy <= radius2) e.hp -= damage;
    }
}

function fireTurrets(state: GameState, dt: number): void {
    ageShotLines(state, dt);
    for (const t of state.turrets) {
        const level = t.level ?? 1;
        const interval = intervalOf(t.splash, level);
        t.charge += dt;
        if (t.charge + TIME_EPS < interval) continue;
        const range = rangeOf(t.splash, level);
        const target = pickTarget(state, t, range * range);
        if (target === null) {
            // Idle turrets hold at most one shot's worth of charge.
            t.charge = Math.min(t.charge, interval);
            continue;
        }
        if (t.splash) splashAt(state, target.x, target.y, level);
        else target.hp -= damageOf(false, level);
        // Carry the overshoot so the average rate doesn't depend on frame timing.
        t.charge -= interval;
        t.flash = t.splash ? SPLASH_FLASH : SHOT_FLASH;
        t.targetX = target.x;
        t.targetY = target.y;
    }
}

function removeDead(state: GameState): void {
    const enemies = state.enemies;
    let w = 0;
    for (const e of enemies) {
        if (e.hp <= 0) {
            const reward = killReward(e.kind);
            state.kills++;
            if (e.kind === 'boss') state.bossKills++;
            state.events.killX.push(e.x);
            state.events.killY.push(e.y);
            state.events.killReward.push(reward);
            state.coins += reward;
            continue;
        }
        enemies[w++] = e;
    }
    enemies.length = w;
}

/** Ages the shot lines only; used each wave frame and while the Scene fades out after the game has ended. */
export function ageShotLines(state: GameState, dt: number): void {
    for (const t of state.turrets) t.flash = Math.max(0, t.flash - dt);
}

/** Advances one frame of the wave phase in the order the spec prescribes. */
export function update(state: GameState, rawDt: number): Phase {
    // Events describe only this frame, even when nothing runs.
    state.events.killX.length = 0;
    state.events.killY.length = 0;
    state.events.killReward.length = 0;
    state.events.leaks = 0;
    if (state.phase !== 'wave') return state.phase;
    const dt = Math.min(rawDt, DT_MAX);
    const total = waveSpawnTotal(state.wave);
    state.spawnClock += dt;
    const before = state.enemies.length;
    spawnDue(state, total);
    moveEnemies(state, dt, before);
    fireTurrets(state, dt);
    removeDead(state);

    if (state.lives <= 0) {
        state.phase = 'gameover';
    } else if (state.spawned >= total && state.enemies.length === 0) {
        endWave(state);
    }
    if (state.phase !== 'wave') state.speed = 1;
    return state.phase;
}

/** Switches between 1x and 2x during a wave; ignored (false) in any other phase. */
export function toggleSpeed(state: GameState): boolean {
    if (state.phase !== 'wave') return false;
    state.speed = state.speed === 1 ? SPEED_RATE : 1;
    return true;
}

/**
 * One rendered frame of the wave: `state.speed` updates in a row, each with the same capped `dt`
 * (so 2x never lets a single step exceed `DT_MAX`). `afterStep` runs after each update, before the next one
 * clears the frame events, and the loop stops as soon as the wave is over.
 */
export function runFrame(state: GameState, rawDt: number, afterStep?: (phase: Phase) => void): Phase {
    const steps = state.speed;
    let phase = state.phase;
    for (let i = 0; i < steps; i++) {
        phase = update(state, rawDt);
        afterStep?.(phase);
        if (phase !== 'wave') break;
    }
    return phase;
}

function endWave(state: GameState): void {
    if (state.wave >= WAVE_MAX) {
        state.phase = 'cleared';
        return;
    }
    state.coins += WAVE_BONUS;
    state.wave++;
    state.phase = 'build';
    clearFailure(state);
    // Turret and slow tower records are rebuilt from the board at the next wave start; drop them so sold ones can't linger.
    state.turrets.length = 0;
    state.slows.length = 0;
    state.selected = null;
}
