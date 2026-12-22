import {
    ARMORED_Y_RATIO, EDGE_MARGIN, EDGE_WEIGHTS_LANDSCAPE, EDGE_WEIGHTS_PORTRAIT, ENEMY_SPECS, ENTER_SPEED,
    GRUNT_DIVE_MAX_INTERVAL, GRUNT_DIVE_MIN_INTERVAL, GRUNT_DIVE_SPEED, GRUNT_MAX_Y_RATIO, GRUNT_MIN_Y_RATIO,
    GRUNT_WARN, GRUNT_WEAVE_AMPLITUDE, GRUNT_WEAVE_PERIOD,
    HEAVY_CHARGE_AT, HEAVY_CHARGE_SPEED, HEAVY_CHARGE_SPEED_LATE, HEAVY_CYCLE, HEAVY_LATE_FROM, HEAVY_RING_RADIUS,
    HEAVY_SURROUND_SPEED, HEAVY_SURROUND_SPEED_LATE, HEAVY_WARN_AT, HEAVY_Y_RATIO,
    RAMMER_HOMING_DURATION, RAMMER_HOMING_FROM, RAMMER_SPEED, RAMMER_TURN_RATE, RAMMER_WARN, RAMMER_Y_RATIO,
    SHOOTER_ALIGN_SPEED, SHOOTER_BOB_AMPLITUDE, SHOOTER_BOB_PERIOD, SHOOTER_RETURN_SPEED, SHOOTER_SWEEP_INTERVAL,
    SHOOTER_SWEEP_SPEED, SHOOTER_SWEEP_WARN, SHOOTER_Y_RATIO,
    SPLITTER_CHILD_COUNT, SPLITTER_CHILD_SPEC, SPLITTER_CHILD_SPEED, SPLITTER_DRIFT_SPEED, SPLITTER_SCATTER_DURATION,
    SPLITTER_SCATTER_SPEED, SPLITTER_Y_RATIO,
    SIDE_STATION_MAX_RATIO, SIDE_STATION_MIN_RATIO, SIDE_Y_MAX_RATIO, SIDE_Y_MIN_RATIO,
    SWAY_RANGE, SWAY_SPEED,
    BOSS_FIRE_INTERVAL,
    CARRIER_DROP_INTERVAL, CARRIER_FIRST_DROP, CARRIER_SPEC, CARRIER_SPEED, CARRIER_Y_RATIO,
    LEECH_ORBIT_RADIUS, LEECH_ORBIT_SPEED, LEECH_SPEC, LEECH_SPEED,
    type ActorKind, type CargoKind, type EnemyKind, type EnemySpec, type SpawnEdge
} from './constants';
import { angleTo, isFullyOffScreen, isOnScreen, randomRange, turnToward, type Point, type Rng } from './geometry';
import { aimAt } from './patterns';
import type { ScreenSize } from './screen';

export type EnemyState =
    | 'enter'        // coming in from off screen to the station
    | 'sway'         // grunt / shooter / armored: swaying at the station
    | 'warn'         // grunt / rammer: telegraphing an attack
    | 'dive'         // grunt: weaving dive toward the locked target
    | 'sweep-warn'   // shooter: telegraphing a sweep
    | 'sweep-align'  // shooter: moving vertically to the locked sweep height
    | 'sweep'        // shooter: charging across to the opposite edge
    | 'sweep-return' // shooter: moving vertically back to the station height
    | 'chase'        // heavy: surrounding and charging the player
    | 'drift'        // splitter: drifting toward the player
    | 'scatter'      // splitter child: spreading out before its dash
    | 'dash'         // rammer / splitter child: charging
    | 'cross'        // carrier: crossing the top of the screen
    | 'orbit'        // leech: chasing its orbit point around the player
    | 'charge'       // boss: charging the locked point
    | 'pause'        // boss: resting after a charge
    | 'return';      // boss: moving vertically back to the station height

export interface Enemy {
    id: number;
    kind: ActorKind;
    x: number;
    y: number;
    hp: number;
    /** HP at spawn; the boss's kill score and HP bar are based on it. */
    maxHp: number;
    radius: number;
    state: EnemyState;
    stateTime: number;
    /** Screen edge the enemy (last) entered from. */
    entry: SpawnEdge;
    /** Where the enemy stops after entering. */
    stationX: number;
    stationY: number;
    swayCenter: number;
    swayDir: number;
    fireTimer: number;
    /** Countdown to the next dive (grunt) or sweep (shooter). */
    actionTimer: number;
    /** Movement direction in radians during a dive or dash. */
    heading: number;
    homingLeft: number;
    originX: number;
    originY: number;
    bobTime: number;
    /** Shooter sweep: the locked height and the edge x it charges to. */
    sweepY: number;
    sweepTargetX: number;
    /** Heavy: its post on the ring around the player, as an angle seen from the player. */
    slotAngle: number;
    /** Boss: the point a charge heads for, and how many volleys it has fired so far. */
    chargeX: number;
    chargeY: number;
    volleys: number;
    /** Boss: its number (1-based) and the charges it still has to make in this attack. */
    bossNo: number;
    chargesLeft: number;
    /** Carrier: the kind it drops, and seconds to its next drop (NaN until its centre first comes on screen). */
    cargo: CargoKind;
    dropTimer: number;
    /** Leech: where it first stood seen from the player (radians), and which way its orbit point turns (1 or -1). */
    orbitAngle: number;
    orbitDir: number;
    /** Number of release bullets currently targeting this enemy. */
    incoming: number;
    removed: boolean;
}

export interface EnemyContext {
    player: Point;
    /** Seconds since the playing phase started. */
    elapsed: number;
    rng: Rng;
    screen: ScreenSize;
}

const EDGES: readonly SpawnEdge[] = ['top', 'left', 'right'];

/** Picks the edge to spawn from, weighted by the screen's orientation. */
export function pickSpawnEdge(rng: Rng, screen: ScreenSize): SpawnEdge {
    const weights = screen.height > screen.width ? EDGE_WEIGHTS_PORTRAIT : EDGE_WEIGHTS_LANDSCAPE;
    let roll = rng() * (weights.top + weights.left + weights.right);
    for (const edge of EDGES) {
        roll -= weights[edge];
        if (roll < 0) return edge;
    }
    return 'top';
}

function topStationY(kind: ActorKind, rng: Rng, height: number): number {
    switch (kind) {
        case 'grunt': return height * randomRange(rng, GRUNT_MIN_Y_RATIO, GRUNT_MAX_Y_RATIO);
        case 'shooter': return height * SHOOTER_Y_RATIO;
        case 'heavy': return height * HEAVY_Y_RATIO;
        case 'splitter': return height * SPLITTER_Y_RATIO;
        case 'armored': return height * ARMORED_Y_RATIO;
        default: return height * RAMMER_Y_RATIO;
    }
}

/** Starts a top entry at (x, y): straight down to the kind's station height at that x. */
function placeTop(e: Enemy, x: number, y: number, rng: Rng, screen: ScreenSize): void {
    e.entry = 'top';
    e.x = x;
    e.y = y;
    e.stationX = x;
    e.stationY = topStationY(e.kind, rng, screen.height);
}

/** Puts the enemy just off a randomly chosen edge, heading for its station. */
function placeAtEdge(e: Enemy, rng: Rng, screen: ScreenSize): void {
    const edge = pickSpawnEdge(rng, screen);
    e.entry = edge;
    if (edge === 'top') {
        placeTop(e, randomRange(rng, EDGE_MARGIN, screen.width - EDGE_MARGIN), -e.radius, rng, screen);
    } else {
        e.y = screen.height * randomRange(rng, SIDE_Y_MIN_RATIO, SIDE_Y_MAX_RATIO);
        e.stationY = e.y;
        const inset = screen.width * randomRange(rng, SIDE_STATION_MIN_RATIO, SIDE_STATION_MAX_RATIO);
        e.x = edge === 'left' ? -e.radius : screen.width + e.radius;
        e.stationX = edge === 'left' ? inset : screen.width - inset;
    }
    setState(e, 'enter');
}

/** A fresh enemy record parked at the origin; callers place it and set its state. */
export function blankEnemy(kind: ActorKind, id: number, hp: number, radius: number): Enemy {
    return {
        id, kind, x: 0, y: 0, hp, maxHp: hp, radius,
        state: 'enter', stateTime: 0, entry: 'top', stationX: 0, stationY: 0,
        swayCenter: 0, swayDir: 1, fireTimer: 0, actionTimer: 0,
        heading: 0, homingLeft: 0, originX: 0, originY: 0,
        bobTime: 0, sweepY: 0, sweepTargetX: 0, slotAngle: 0,
        chargeX: 0, chargeY: 0, volleys: 0, bossNo: 0, chargesLeft: 0, cargo: 'grunt', dropTimer: NaN, orbitAngle: 0, orbitDir: 1, incoming: 0, removed: false
    };
}

export function createEnemy(kind: EnemyKind, id: number, rng: Rng, screen: ScreenSize): Enemy {
    const spec = ENEMY_SPECS[kind];
    const e = blankEnemy(kind, id, spec.hp, spec.radius);
    placeAtEdge(e, rng, screen);
    return e;
}

/** HP, score, radius and fire interval of every actor but the boss (whose stats depend on its number). */
export function specOf(kind: Exclude<ActorKind, 'boss'>): EnemySpec {
    if (kind === 'carrier') return CARRIER_SPEC;
    if (kind === 'leech') return LEECH_SPEC;
    return kind === 'splitterChild' ? SPLITTER_CHILD_SPEC : ENEMY_SPECS[kind];
}

/** Seconds between an actor's volleys; 0 means it never fires. */
export function fireIntervalOf(kind: ActorKind): number {
    return kind === 'boss' ? BOSS_FIRE_INTERVAL : specOf(kind).fireInterval;
}

/** Slack for timers summed from frame deltas: 24 frames of 1/60 s add up to just under 0.4 s. */
export const TIMER_EPSILON = 1e-6;

export function setState(e: Enemy, state: EnemyState): void {
    e.state = state;
    e.stateTime = 0;
}

/** Moves `from` toward `to` by at most `step`; returns the new value. */
export function approach(from: number, to: number, step: number): number {
    if (Math.abs(to - from) <= step) return to;
    return from + Math.sign(to - from) * step;
}

function enter(e: Enemy, dt: number, rng: Rng): void {
    const step = ENTER_SPEED * dt;
    if (e.entry === 'top') e.y = approach(e.y, e.stationY, step);
    else e.x = approach(e.x, e.stationX, step);
    if (e.x === e.stationX && e.y === e.stationY) arrive(e, rng);
}

function arrive(e: Enemy, rng: Rng): void {
    e.swayCenter = e.x;
    e.fireTimer = fireIntervalOf(e.kind) / 2;
    switch (e.kind) {
        case 'grunt':
            e.actionTimer = randomRange(rng, GRUNT_DIVE_MIN_INTERVAL, GRUNT_DIVE_MAX_INTERVAL);
            setState(e, 'sway');
            break;
        case 'shooter':
            e.actionTimer = SHOOTER_SWEEP_INTERVAL;
            e.bobTime = 0;
            setState(e, 'sway');
            break;
        case 'armored':
            setState(e, 'sway');
            break;
        case 'heavy':
            setState(e, 'chase');
            break;
        case 'splitter':
            setState(e, 'drift');
            break;
        default:
            setState(e, 'warn');
    }
}

/** Moves back and forth within ±SWAY_RANGE of swayCenter, bouncing at the edge margins. */
export function sway(e: Enemy, dt: number, screenWidth: number): void {
    const lo = Math.max(e.swayCenter - SWAY_RANGE, EDGE_MARGIN);
    const hi = Math.min(e.swayCenter + SWAY_RANGE, screenWidth - EDGE_MARGIN);
    e.x += e.swayDir * SWAY_SPEED * dt;
    if (e.x >= hi) {
        e.x = hi;
        e.swayDir = -1;
    } else if (e.x <= lo) {
        e.x = lo;
        e.swayDir = 1;
    }
}

function updateGrunt(e: Enemy, dt: number, ctx: EnemyContext): void {
    switch (e.state) {
        case 'sway':
            sway(e, dt, ctx.screen.width);
            e.actionTimer -= dt;
            if (e.actionTimer <= 0) setState(e, 'warn');
            break;
        case 'warn':
            if (e.stateTime >= GRUNT_WARN) {
                e.heading = angleTo(e, ctx.player);
                e.originX = e.x;
                e.originY = e.y;
                setState(e, 'dive');
            }
            break;
        case 'dive': {
            const travel = GRUNT_DIVE_SPEED * e.stateTime;
            const weave = GRUNT_WEAVE_AMPLITUDE * Math.sin((Math.PI * 2 * e.stateTime) / GRUNT_WEAVE_PERIOD);
            const cos = Math.cos(e.heading);
            const sin = Math.sin(e.heading);
            e.x = e.originX + cos * travel - sin * weave;
            e.y = e.originY + sin * travel + cos * weave;
            if (isFullyOffScreen(e, e.radius, ctx.screen)) placeAtEdge(e, ctx.rng, ctx.screen);
            break;
        }
    }
}

function updateShooter(e: Enemy, dt: number, ctx: EnemyContext): void {
    const { screen } = ctx;
    switch (e.state) {
        case 'sway':
            sway(e, dt, screen.width);
            e.bobTime += dt;
            e.y = e.stationY + SHOOTER_BOB_AMPLITUDE * Math.sin((Math.PI * 2 * e.bobTime) / SHOOTER_BOB_PERIOD);
            e.actionTimer -= dt;
            if (e.actionTimer <= 0) setState(e, 'sweep-warn');
            break;
        case 'sweep-warn':
            if (e.stateTime >= SHOOTER_SWEEP_WARN) {
                e.sweepY = ctx.player.y;
                e.sweepTargetX = e.x < screen.width / 2 ? screen.width - EDGE_MARGIN : EDGE_MARGIN;
                setState(e, 'sweep-align');
            }
            break;
        case 'sweep-align':
            e.y = approach(e.y, e.sweepY, SHOOTER_ALIGN_SPEED * dt);
            if (e.y === e.sweepY) setState(e, 'sweep');
            break;
        case 'sweep':
            e.x = approach(e.x, e.sweepTargetX, SHOOTER_SWEEP_SPEED * dt);
            if (e.x === e.sweepTargetX) setState(e, 'sweep-return');
            break;
        case 'sweep-return':
            e.y = approach(e.y, e.stationY, SHOOTER_RETURN_SPEED * dt);
            if (e.y === e.stationY) {
                e.swayCenter = e.x;
                e.bobTime = 0;
                e.actionTimer = SHOOTER_SWEEP_INTERVAL;
                setState(e, 'sway');
            }
            break;
    }
}

export type HeavyPhase = 'surround' | 'warn' | 'charge';

/** Where the shared heavy clock is: surrounding, flashing before a charge, or charging. */
export function heavyPhase(elapsed: number): HeavyPhase {
    const t = elapsed % HEAVY_CYCLE;
    if (t >= HEAVY_CHARGE_AT) return 'charge';
    if (t >= HEAVY_WARN_AT) return 'warn';
    return 'surround';
}

/**
 * Spreads the chasing heavies evenly around the player: the i-th oldest gets the angle
 * φ + 2πi/n, where φ points from the player to the oldest one. Enemies are kept in spawn
 * order, so array order is age order.
 */
export function assignHeavySlots(enemies: readonly Enemy[], player: Point): void {
    let n = 0;
    let oldest: Enemy | null = null;
    for (const e of enemies) {
        if (e.kind !== 'heavy' || e.state !== 'chase' || e.removed) continue;
        if (!oldest) oldest = e;
        n++;
    }
    if (!oldest) return;
    const phi = angleTo(player, oldest);
    let i = 0;
    for (const e of enemies) {
        if (e.kind !== 'heavy' || e.state !== 'chase' || e.removed) continue;
        e.slotAngle = phi + (Math.PI * 2 * i) / n;
        i++;
    }
}

/** Moves toward (tx, ty) by at most `step`, stopping on it. */
export function moveToward(e: Enemy, tx: number, ty: number, step: number): void {
    const dx = tx - e.x;
    const dy = ty - e.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= step) {
        e.x = tx;
        e.y = ty;
    } else {
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
    }
}

function updateHeavy(e: Enemy, dt: number, ctx: EnemyContext): void {
    const late = ctx.elapsed >= HEAVY_LATE_FROM;
    const p = ctx.player;
    if (heavyPhase(ctx.elapsed) === 'charge') {
        moveToward(e, p.x, p.y, (late ? HEAVY_CHARGE_SPEED_LATE : HEAVY_CHARGE_SPEED) * dt);
        return;
    }
    const tx = p.x + Math.cos(e.slotAngle) * HEAVY_RING_RADIUS;
    const ty = p.y + Math.sin(e.slotAngle) * HEAVY_RING_RADIUS;
    moveToward(e, tx, ty, (late ? HEAVY_SURROUND_SPEED_LATE : HEAVY_SURROUND_SPEED) * dt);
}

function updateRammer(e: Enemy, dt: number, ctx: EnemyContext): void {
    if (e.state === 'warn') {
        if (e.stateTime >= RAMMER_WARN) {
            e.heading = angleTo(e, ctx.player);
            e.homingLeft = ctx.elapsed >= RAMMER_HOMING_FROM ? RAMMER_HOMING_DURATION : 0;
            setState(e, 'dash');
        }
        return;
    }
    if (e.homingLeft > 0) {
        e.heading = turnToward(e.heading, angleTo(e, ctx.player), RAMMER_TURN_RATE * dt);
        e.homingLeft -= dt;
    }
    e.x += Math.cos(e.heading) * RAMMER_SPEED * dt;
    e.y += Math.sin(e.heading) * RAMMER_SPEED * dt;
    if (isFullyOffScreen(e, e.radius, ctx.screen)) e.removed = true;
}

/**
 * The children a splitter killed by a release bullet splits into, at its last position: child i
 * scatters at heading + 90° + i·360°/SPLITTER_CHILD_COUNT, i.e. to both sides of the killing bullet.
 */
export function createSplitterChildren(parent: Point, heading: number, firstId: number, screen: ScreenSize): Enemy[] {
    const children: Enemy[] = [];
    for (let i = 0; i < SPLITTER_CHILD_COUNT; i++) {
        const c = blankEnemy('splitterChild', firstId + i, SPLITTER_CHILD_SPEC.hp, SPLITTER_CHILD_SPEC.radius);
        c.x = parent.x;
        c.y = parent.y;
        c.heading = heading + Math.PI / 2 + (i * Math.PI * 2) / SPLITTER_CHILD_COUNT;
        clampInside(c, screen);
        setState(c, 'scatter');
        children.push(c);
    }
    return children;
}

/** Seconds a scattering child has left before its dash; the dash and its warning blink both read this. */
export function scatterLeft(e: Pick<Enemy, 'stateTime'>): number {
    return SPLITTER_SCATTER_DURATION - e.stateTime;
}

/** Keeps the whole enemy on screen, so a scattering child stays a valid release target. */
function clampInside(e: Enemy, screen: ScreenSize): void {
    e.x = Math.min(Math.max(e.x, e.radius), screen.width - e.radius);
    e.y = Math.min(Math.max(e.y, e.radius), screen.height - e.radius);
}

function updateSplitter(e: Enemy, dt: number, ctx: EnemyContext): void {
    moveToward(e, ctx.player.x, ctx.player.y, SPLITTER_DRIFT_SPEED * dt);
}

function updateSplitterChild(e: Enemy, dt: number, ctx: EnemyContext): void {
    if (e.state === 'scatter') {
        e.x += Math.cos(e.heading) * SPLITTER_SCATTER_SPEED * dt;
        e.y += Math.sin(e.heading) * SPLITTER_SCATTER_SPEED * dt;
        clampInside(e, ctx.screen);
        if (scatterLeft(e) <= TIMER_EPSILON) {
            e.heading = aimAt(e, ctx.player);
            setState(e, 'dash');
        }
        return;
    }
    e.x += Math.cos(e.heading) * SPLITTER_CHILD_SPEED * dt;
    e.y += Math.sin(e.heading) * SPLITTER_CHILD_SPEED * dt;
    if (!isOnScreen(e, ctx.screen)) e.removed = true;
}

function canFire(e: Enemy, screen: ScreenSize): boolean {
    if (fireIntervalOf(e.kind) <= 0 || !isOnScreen(e, screen)) return false;
    switch (e.kind) {
        case 'grunt': return e.state === 'sway';
        case 'heavy': return e.state === 'chase';
        default: return e.state !== 'enter';
    }
}

/** A carrier just off the left (rng below 0.5) or right edge, crossing toward the other side with `cargo`. */
export function createCarrier(id: number, cargo: CargoKind, rng: Rng, screen: ScreenSize): Enemy {
    const e = blankEnemy('carrier', id, CARRIER_SPEC.hp, CARRIER_SPEC.radius);
    e.cargo = cargo;
    e.entry = rng() < 0.5 ? 'left' : 'right';
    e.x = e.entry === 'left' ? -e.radius : screen.width + e.radius;
    e.y = screen.height * CARRIER_Y_RATIO;
    setState(e, 'cross');
    return e;
}

/**
 * Moves a carrier across by dt seconds; returns true when it drops an enemy this frame. The drop clock
 * starts (without this frame's dt) on the first frame its centre is on screen, keeps any overshoot between
 * drops, and stops once the centre leaves. The carrier vanishes when its centre passes the far edge.
 */
export function updateCarrier(e: Enemy, dt: number, screen: ScreenSize): boolean {
    e.stateTime += dt;
    const dir = e.entry === 'left' ? 1 : -1;
    e.x += dir * CARRIER_SPEED * dt;
    if (dir > 0 ? e.x > screen.width : e.x < 0) {
        e.removed = true;
        return false;
    }
    if (!isOnScreen(e, screen)) return false;
    if (Number.isNaN(e.dropTimer)) {
        e.dropTimer = CARRIER_FIRST_DROP;
        return false;
    }
    e.dropTimer -= dt;
    if (e.dropTimer > TIMER_EPSILON) return false;
    e.dropTimer += CARRIER_DROP_INTERVAL;
    return true;
}

/**
 * An enemy a carrier drops at `from`: it enters like a top entry at that x (kept within the edge margins),
 * dropping straight down to its kind's station height.
 */
export function createDroppedEnemy(kind: CargoKind, id: number, from: Point, rng: Rng, screen: ScreenSize): Enemy {
    const spec = ENEMY_SPECS[kind];
    const e = blankEnemy(kind, id, spec.hp, spec.radius);
    placeTop(e, Math.min(Math.max(from.x, EDGE_MARGIN), screen.width - EDGE_MARGIN), from.y, rng, screen);
    setState(e, 'enter');
    return e;
}

/**
 * A leech just off a randomly chosen edge (same odds and spots as a regular entry, but outside the screen by its
 * radius), circling the player the way a coin from `rng` says. It has no station: it orbits from the first frame.
 */
export function createLeech(id: number, player: Point, rng: Rng, screen: ScreenSize): Enemy {
    const e = blankEnemy('leech', id, LEECH_SPEC.hp, LEECH_SPEC.radius);
    e.entry = pickSpawnEdge(rng, screen);
    if (e.entry === 'top') {
        e.x = randomRange(rng, EDGE_MARGIN, screen.width - EDGE_MARGIN);
        e.y = -e.radius;
    } else {
        e.y = screen.height * randomRange(rng, SIDE_Y_MIN_RATIO, SIDE_Y_MAX_RATIO);
        e.x = e.entry === 'left' ? -e.radius : screen.width + e.radius;
    }
    e.orbitDir = rng() < 0.5 ? 1 : -1;
    e.orbitAngle = Math.atan2(e.y - player.y, e.x - player.x);
    return e;
}

/** The point a leech is chasing `seconds` after it appeared: LEECH_ORBIT_RADIUS from the player, turning at LEECH_ORBIT_SPEED. */
export function leechOrbitPoint(e: Pick<Enemy, 'orbitAngle' | 'orbitDir'>, seconds: number, player: Point): Point {
    const angle = e.orbitAngle + e.orbitDir * LEECH_ORBIT_SPEED * seconds;
    return { x: player.x + Math.cos(angle) * LEECH_ORBIT_RADIUS, y: player.y + Math.sin(angle) * LEECH_ORBIT_RADIUS };
}

/** Moves a leech toward its orbit point by at most LEECH_SPEED·dt. The frame it appears counts as second 0. */
export function updateLeech(e: Enemy, dt: number, player: Point): void {
    if (e.state === 'enter') setState(e, 'orbit');
    else e.stateTime += dt;
    const target = leechOrbitPoint(e, e.stateTime, player);
    // Float slack: a leech pushed out to the radius may sit a hair inside it, and still counts as on the orbit.
    const wasOutside = Math.hypot(e.x - player.x, e.y - player.y) >= LEECH_ORBIT_RADIUS - TIMER_EPSILON;
    moveToward(e, target.x, target.y, LEECH_SPEED * dt);
    if (wasOutside) keepOutsideOrbit(e, player);
}

/** A leech that began its move outside the orbit never ends it inside: it is pushed back out along the line from the player. */
function keepOutsideOrbit(e: Enemy, player: Point): void {
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    const dist = Math.hypot(dx, dy);
    // dist is never 0 here: one step (LEECH_SPEED × dt) cannot carry a leech from the orbit radius onto the player.
    if (dist >= LEECH_ORBIT_RADIUS) return;
    e.x = player.x + (dx / dist) * LEECH_ORBIT_RADIUS;
    e.y = player.y + (dy / dist) * LEECH_ORBIT_RADIUS;
}

/** Advances one enemy by dt seconds (not the boss, a carrier or a leech, which have their own). Returns true when it fires a volley this frame. */
export function updateEnemy(e: Enemy, dt: number, ctx: EnemyContext): boolean {
    e.stateTime += dt;
    if (e.state === 'enter') {
        enter(e, dt, ctx.rng);
        return false;
    }
    switch (e.kind) {
        case 'grunt': updateGrunt(e, dt, ctx); break;
        case 'shooter': updateShooter(e, dt, ctx); break;
        case 'heavy': updateHeavy(e, dt, ctx); break;
        case 'splitter': updateSplitter(e, dt, ctx); break;
        case 'splitterChild': updateSplitterChild(e, dt, ctx); break;
        case 'armored': sway(e, dt, ctx.screen.width); break;
        default: updateRammer(e, dt, ctx);
    }
    if (e.removed || !canFire(e, ctx.screen)) return false;
    e.fireTimer -= dt;
    if (e.fireTimer > 0) return false;
    e.fireTimer += fireIntervalOf(e.kind);
    return true;
}
