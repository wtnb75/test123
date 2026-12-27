import {
    ENEMY_H,
    ENEMY_W,
    PLAYER_H,
    PLAYER_W,
    PX_PER_METER,
    type EnemyDef,
    SCREEN_WIDTH,
    SPIKE_H,
    SPIKE_W,
    type SpikeDef,
    type StageDef,
    STAGE_ENEMIES,
    STAGE_SPIKES,
} from '../params';
import type { Player } from './physics';
import { type Rect, rectsOverlap } from './walls';

/** A fixed spike block in world coordinates (docs/spec/stages.md "トゲと横切る敵"). */
export type Spike = Rect;

/** A patrolling enemy in world coordinates: x is the centre, y the top edge. */
export interface Enemy {
    x: number;
    y: number;
    w: number;
    h: number;
    /** Horizontal velocity (negative moves left); bounces at the screen edges. */
    vx: number;
}

/** The fixed spikes of a stage in world coordinates; empty on stage 1. */
export function spikesFor(stage: StageDef, startY: number): Spike[] {
    return (STAGE_SPIKES[stage.number] ?? []).map((d: SpikeDef) => ({
        x: d.x,
        y: startY - d.topMeters * PX_PER_METER,
        w: SPIKE_W,
        h: SPIKE_H,
    }));
}

/** The patrolling enemies of a stage in world coordinates; empty on stages 1 and 2. */
export function enemiesFor(stage: StageDef, startY: number): Enemy[] {
    return (STAGE_ENEMIES[stage.number] ?? []).map((d: EnemyDef) => ({
        x: d.x,
        y: startY - d.topMeters * PX_PER_METER,
        w: ENEMY_W,
        h: ENEMY_H,
        vx: d.dir * d.speed,
    }));
}

/** Moves every enemy horizontally by vx x dt; it bounces at the left and right screen edges. */
export function stepEnemies(enemies: Enemy[], dt: number): void {
    const minX = ENEMY_W / 2;
    const maxX = SCREEN_WIDTH - ENEMY_W / 2;
    for (const e of enemies) {
        e.x += e.vx * dt;
        if (e.x <= minX) {
            e.x = minX;
            e.vx = Math.abs(e.vx);
        } else if (e.x >= maxX) {
            e.x = maxX;
            e.vx = -Math.abs(e.vx);
        }
    }
}

const playerRect = (player: Pick<Player, 'x' | 'y'>): Rect => ({
    x: player.x - PLAYER_W / 2,
    y: player.y - PLAYER_H,
    w: PLAYER_W,
    h: PLAYER_H,
});

/** True when a spike and the player overlap with positive area (touching edges do not count). */
export function spikeTouchesPlayer(spike: Spike, player: Pick<Player, 'x' | 'y'>): boolean {
    return rectsOverlap(spike, playerRect(player));
}

/** True when an enemy and the player overlap with positive area (touching edges do not count). */
export function enemyTouchesPlayer(enemy: Enemy, player: Pick<Player, 'x' | 'y'>): boolean {
    return rectsOverlap({ x: enemy.x - enemy.w / 2, y: enemy.y, w: enemy.w, h: enemy.h }, playerRect(player));
}
