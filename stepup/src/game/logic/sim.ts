import {
    DT_MAX,
    FIXED_DT,
    type GameMode,
    GOAL_H,
    GOAL_VIEW_MARGIN,
    INVULN_SEC,
    ITEM_OFFSCREEN,
    LIVES,
    PLATFORM_H,
    PLAYER_H,
    PX_PER_METER,
    type StageDef,
    START_Y_RATIO,
} from '../params';
import { type BulletField, bulletHitsPlayer, createBulletField, stepBullets } from './bullets';
import { meters, scrollSpeed } from './difficulty';
import { type Enemy, enemiesFor, enemyTouchesPlayer, type Spike, spikeTouchesPlayer, spikesFor, stepEnemies } from './hazards';
import { type Item, itemTouchesPlayer, itemY, stageItems } from './items';
import {
    type Platform,
    type Player,
    createPlayer,
    createWidePlatform,
    pressAction,
    stepPlayer,
    tickTimers,
} from './physics';
import { FIRST_STAGE, stageForMode } from './stages';
import { type Wall, wallsFor } from './walls';

export type Outcome = 'clear' | 'hit' | 'left-behind';

/** What ended the run with a `hit` (docs/spec/lives.md; priority bullet > enemy > spike). */
export type HitCause = 'bullet' | 'enemy' | 'spike';

export interface Sim {
    /** Normal stages or the goal-less endless mode (docs/spec/endless.md). */
    mode: GameMode;
    stage: StageDef;
    /** Logical height of the screen. */
    height: number;
    startY: number;
    /** Unreachable (-Infinity) in endless: no clear, and the scroll never stops. */
    goalY: number;
    /** World y of the top edge of the view; it decreases as the screen scrolls up. */
    viewTop: number;
    /** Highest (smallest y) the feet have reached. */
    highestFeetY: number;
    player: Player;
    platforms: Platform[];
    /** Fixed walls of the stage (none on stage 1; docs/spec/stages.md "壁"). */
    walls: Wall[];
    /** Fixed spikes of the stage (docs/spec/stages.md "トゲと横切る敵"). */
    spikes: Spike[];
    /** Patrolling enemies of the stage. */
    enemies: Enemy[];
    field: BulletField;
    /** Items in the view (stage 2 and 3 only; docs/spec/items.md). */
    items: Item[];
    /** Index of the next fixed item slot whose height has not been reached yet. */
    nextItem: number;
    /** Whether a barrier is held (blocks the next hit once). */
    barrier: boolean;
    /** Lives left; the run ends with a `hit` when a hit takes the last one. */
    lives: number;
    /** Seconds of invulnerability left after a hit (bullets pass through while it is above 0). */
    invuln: number;
    /** What caused the last hit (the fatal one is passed to Result). */
    hitCause: HitCause | null;
    outcome: Outcome | null;
    /** Seconds received but not yet spent in FIXED_DT steps (carried to the next frame). */
    stepAcc: number;
    /** Button presses received but not yet applied (kept over frames that run no step). */
    pendingActions: number;
}

/** World y of the start ground's top surface for a screen height. */
export const startYFor = (height: number): number => Math.round(height * START_Y_RATIO);

export function createSim(height: number, stage: StageDef = FIRST_STAGE, mode: GameMode = 'stage'): Sim {
    const endless = mode === 'endless';
    const effective = endless ? stageForMode(mode, stage.number) : stage;
    const startY = startYFor(height);
    // Endless has no goal: an unreachable goalY keeps the clear check false and lets the scroll keep going.
    const goalY = endless ? Number.NEGATIVE_INFINITY : startY - effective.goalMeters * PX_PER_METER;
    const platforms = [createWidePlatform('ground', startY, PLATFORM_H)];
    if (!endless) platforms.push(createWidePlatform('goal', goalY, GOAL_H));
    return {
        mode,
        stage: effective,
        height,
        startY,
        goalY,
        viewTop: 0,
        highestFeetY: startY,
        player: createPlayer(startY),
        platforms,
        walls: wallsFor(effective, startY),
        spikes: spikesFor(effective, startY),
        enemies: enemiesFor(effective, startY),
        field: createBulletField(),
        items: [],
        nextItem: 0,
        barrier: false,
        lives: LIVES,
        invuln: 0,
        hitCause: null,
        outcome: null,
        stepAcc: 0,
        pendingActions: 0,
    };
}

export const simMeters = (s: Sim): number => meters(s.startY, s.highestFeetY);

/** The feet have reached the goal height (in the air too; landing is not waited for). */
export const isCleared = (player: Player, goalY: number): boolean => player.y <= goalY;

/** The head is below the bottom edge of the view. */
export const isLeftBehind = (player: Player, viewBottom: number): boolean => player.y - PLAYER_H > viewBottom;

/**
 * Hit check of a frame. Not invulnerable and touching a bullet, spike or enemy: every touching bullet
 * is removed (spikes and enemies stay). A held barrier takes the hit instead (no life lost, the barrier
 * is spent and the usual invulnerability starts); otherwise one life is lost, and a life that remains
 * starts the invulnerability. The cause is kept with priority bullet > enemy > spike. Returns true when
 * the hit took the last life.
 */
export function resolveHits(s: Sim): boolean {
    if (s.invuln > 0) return false;
    let bulletTouched = false;
    const bullets = s.field.bullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
        if (!bulletHitsPlayer(bullets[i], s.player)) continue;
        bullets.splice(i, 1);
        bulletTouched = true;
    }
    const enemyTouched = s.enemies.some((e) => enemyTouchesPlayer(e, s.player));
    const spikeTouched = s.spikes.some((sp) => spikeTouchesPlayer(sp, s.player));
    if (!bulletTouched && !enemyTouched && !spikeTouched) return false;
    if (s.barrier) {
        s.barrier = false;
        s.invuln = INVULN_SEC;
        return false;
    }
    s.hitCause = bulletTouched ? 'bullet' : enemyTouched ? 'enemy' : 'spike';
    s.lives = Math.max(0, s.lives - 1);
    if (s.lives > 0) s.invuln = INVULN_SEC;
    return s.lives === 0;
}

/**
 * Item slots that reach the top edge of the view appear as items (a heal slot only while a life is
 * missing), then the items touched by the player take effect and leave: heal restores one life (up to
 * LIVES), barrier sets `barrier`. Items that fell ITEM_OFFSCREEN below the bottom edge are dropped.
 */
function stepItems(s: Sim): void {
    const defs = stageItems(s.stage);
    while (s.nextItem < defs.length) {
        const def = defs[s.nextItem];
        const y = itemY(s.startY, def);
        if (y < s.viewTop) break; // still above the top edge of the view
        s.nextItem++;
        if (def.kind === 'heal' && s.lives >= LIVES) continue;
        s.items.push({ kind: def.kind, x: def.x, y });
    }
    const bottom = s.viewTop + s.height + ITEM_OFFSCREEN;
    for (let i = s.items.length - 1; i >= 0; i--) {
        const item = s.items[i];
        if (itemTouchesPlayer(item, s.player)) {
            s.items.splice(i, 1);
            if (item.kind === 'heal') s.lives = Math.min(LIVES, s.lives + 1);
            else s.barrier = true;
        } else if (item.y > bottom) {
            s.items.splice(i, 1);
        }
    }
}

/** The end condition that holds now, by priority fatal hit > left-behind > clear; null while playing. */
export function judge(s: Sim, fatalHit = false): Outcome | null {
    if (fatalHit) return 'hit';
    if (isLeftBehind(s.player, s.viewTop + s.height)) return 'left-behind';
    if (isCleared(s.player, s.goalY)) return 'clear';
    return null;
}

/**
 * One fixed step in the spec's order: actions, timers, scroll, player, highest point, enemies,
 * bullets, hits, end check. `actions` are the button presses applied at the start of this step.
 */
function stepOnce(s: Sim, dir: number, actions: number, rng: () => number): void {
    const dt = FIXED_DT;
    for (let i = 0; i < actions; i++) pressAction(s.player, s.platforms, s.walls);
    tickTimers(s.player, s.platforms, dt);
    s.invuln = Math.max(0, s.invuln - dt);
    s.viewTop = Math.max(s.goalY - GOAL_VIEW_MARGIN, s.viewTop - scrollSpeed(simMeters(s)) * dt);
    stepPlayer(s.player, dir, dt, s.platforms, s.viewTop, s.walls);
    s.highestFeetY = Math.min(s.highestFeetY, s.player.y);
    stepEnemies(s.enemies, dt);
    stepBullets(s.field, dt, s.viewTop, s.height, simMeters(s), rng, s.stage, s.player, s.walls);
    stepItems(s);
    s.outcome = judge(s, resolveHits(s));
}

/** Most fixed steps one frame runs (`dt` is cut to DT_MAX by the caller). */
const MAX_STEPS_PER_FRAME = Math.round(DT_MAX / FIXED_DT);

/**
 * Fixed steps `stepAcc` seconds of accumulated time run for a frame of `dt`. The tiny epsilon keeps frame
 * times that are exact multiples of FIXED_DT (1/60, 0.1 s, ...) from losing a step to the rounding of the
 * carried remainder. For a frame `dt` cut to DT_MAX (the spec's precondition), the cap keeps the bound of
 * `floor(DT_MAX / FIXED_DT)` steps per frame even when the carried remainder sits at the edge of that
 * tolerance; a larger `dt` (only passed directly by tests) still advances in full.
 */
const stepCount = (stepAcc: number, dt: number): number => {
    const steps = Math.floor(stepAcc / FIXED_DT + 1e-9);
    return dt <= DT_MAX ? Math.min(steps, MAX_STEPS_PER_FRAME) : steps;
};

/** Whether a frame with `dt` runs at least one fixed step from the carried remainder (does not advance `s`). */
export function willRunStep(s: Sim, dt: number): boolean {
    return stepCount(s.stepAcc + Math.max(dt, 0), dt) > 0;
}

/**
 * One frame of play, advanced in fixed FIXED_DT (1/120 s) steps (docs/spec.md "Game の 1 フレームの進め方").
 * `dir` is the move direction (-1..1), `actions` the button presses since the last frame. `dt` (already cut
 * to DT_MAX by the caller) is added to the carried remainder; one step runs per FIXED_DT that has accumulated
 * and the rest carries over to the next frame. The actions are applied once, on the first step that runs in
 * this frame; on a frame that runs no step they wait for the next one. No-op after the end.
 */
export function stepSim(s: Sim, dir: number, actions: number, dt: number, rng: () => number): void {
    if (s.outcome) return;
    s.pendingActions += actions;
    s.stepAcc += Math.max(dt, 0);
    const steps = stepCount(s.stepAcc, dt);
    if (steps <= 0) return;
    s.stepAcc = Math.max(0, s.stepAcc - steps * FIXED_DT);
    for (let i = 0; i < steps && !s.outcome; i++) {
        const presses = s.pendingActions;
        s.pendingActions = 0;
        stepOnce(s, dir, presses, rng);
    }
}
