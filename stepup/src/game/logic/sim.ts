import {
    GOAL_H,
    GOAL_VIEW_MARGIN,
    INVULN_SEC,
    LIVES,
    PLATFORM_H,
    PLAYER_H,
    PX_PER_METER,
    type StageDef,
    START_Y_RATIO,
} from '../params';
import { type BulletField, bulletHitsPlayer, createBulletField, stepBullets } from './bullets';
import { meters, scrollSpeed } from './difficulty';
import {
    type Platform,
    type Player,
    createPlayer,
    createWidePlatform,
    pressAction,
    stepPlayer,
    tickTimers,
} from './physics';
import { FIRST_STAGE } from './stages';
import { type Wall, wallsFor } from './walls';

export type Outcome = 'clear' | 'hit' | 'left-behind';

export interface Sim {
    stage: StageDef;
    /** Logical height of the screen. */
    height: number;
    startY: number;
    goalY: number;
    /** World y of the top edge of the view; it decreases as the screen scrolls up. */
    viewTop: number;
    /** Highest (smallest y) the feet have reached. */
    highestFeetY: number;
    player: Player;
    platforms: Platform[];
    /** Fixed walls of the stage (none on stage 1; docs/spec/stages.md "壁"). */
    walls: Wall[];
    field: BulletField;
    /** Lives left; the run ends with a `hit` when a hit takes the last one. */
    lives: number;
    /** Seconds of invulnerability left after a hit (bullets pass through while it is above 0). */
    invuln: number;
    outcome: Outcome | null;
}

/** World y of the start ground's top surface for a screen height. */
export const startYFor = (height: number): number => Math.round(height * START_Y_RATIO);

export function createSim(height: number, stage: StageDef = FIRST_STAGE): Sim {
    const startY = startYFor(height);
    const goalY = startY - stage.goalMeters * PX_PER_METER;
    return {
        stage,
        height,
        startY,
        goalY,
        viewTop: 0,
        highestFeetY: startY,
        player: createPlayer(startY),
        platforms: [createWidePlatform('ground', startY, PLATFORM_H), createWidePlatform('goal', goalY, GOAL_H)],
        walls: wallsFor(stage, startY),
        field: createBulletField(),
        lives: LIVES,
        invuln: 0,
        outcome: null,
    };
}

export const simMeters = (s: Sim): number => meters(s.startY, s.highestFeetY);

/** Standing on the goal platform. */
export const isCleared = (player: Player, goalY: number): boolean => player.onGround && player.y <= goalY + 0.5;

/** The head is below the bottom edge of the view. */
export const isLeftBehind = (player: Player, viewBottom: number): boolean => player.y - PLAYER_H > viewBottom;

/**
 * Hit check of a frame. Not invulnerable and touching a bullet: every touching bullet is removed and one life is
 * lost; a life that remains starts the invulnerability. Returns true when the hit took the last life.
 */
export function resolveHits(s: Sim): boolean {
    if (s.invuln > 0) return false;
    let touched = false;
    const bullets = s.field.bullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
        if (!bulletHitsPlayer(bullets[i], s.player)) continue;
        bullets.splice(i, 1);
        touched = true;
    }
    if (!touched) return false;
    s.lives = Math.max(0, s.lives - 1);
    if (s.lives > 0) s.invuln = INVULN_SEC;
    return s.lives === 0;
}

/** The end condition that holds now, by priority fatal hit > left-behind > clear; null while playing. */
export function judge(s: Sim, fatalHit = false): Outcome | null {
    if (fatalHit) return 'hit';
    if (isLeftBehind(s.player, s.viewTop + s.height)) return 'left-behind';
    if (isCleared(s.player, s.goalY)) return 'clear';
    return null;
}

/**
 * One frame of play in the spec's order: actions, timers, scroll, player, highest point, bullets, hits, end check.
 * `dir` is the move direction (-1..1), `actions` the button presses since the last frame. No-op after the end.
 */
export function stepSim(s: Sim, dir: number, actions: number, dt: number, rng: () => number): void {
    if (s.outcome) return;
    for (let i = 0; i < actions; i++) pressAction(s.player, s.platforms, s.walls);
    tickTimers(s.player, s.platforms, dt);
    s.invuln = Math.max(0, s.invuln - dt);
    s.viewTop = Math.max(s.goalY - GOAL_VIEW_MARGIN, s.viewTop - scrollSpeed(simMeters(s)) * dt);
    stepPlayer(s.player, dir, dt, s.platforms, s.viewTop, s.walls);
    s.highestFeetY = Math.min(s.highestFeetY, s.player.y);
    stepBullets(s.field, dt, s.viewTop, s.height, simMeters(s), rng, s.stage, s.player, s.walls);
    s.outcome = judge(s, resolveHits(s));
}
