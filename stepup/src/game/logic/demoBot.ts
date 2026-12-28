// The Title demo's bot (docs/spec/title-demo.md "ボット"): a pure function of the sim and the demo clock.
// It jumps on the ground, builds a platform only once it has fallen low enough on the screen (so it stays in
// the middle of the view instead of climbing to the top), dodges the bullets and wanders sideways.
import {
    BULLET_R,
    DEMO_BUILD_Y_RATIO,
    DEMO_DODGE_REACH,
    DEMO_DODGE_WEIGHT,
    DEMO_EDGE_MARGIN,
    DEMO_EDGE_WEIGHT,
    DEMO_MOVE_LOOKAHEAD,
    DEMO_ROAM_DEADZONE,
    DEMO_ROAM_WEIGHT,
    DEMO_ROAM_X_PERIOD,
    DEMO_ROAM_X_RATIO,
    MOVE_SPEED,
    PLAYER_H,
    PLAYER_W,
    SCREEN_WIDTH,
} from '../params';
import type { Bullet, Warn } from './bullets';
import type { Sim } from './sim';

/** The inputs of one frame: the move direction (-1..1) and the presses (0 or 1). */
export interface DemoInput {
    dir: number;
    actions: number;
}

/** Order the bot tries its moves in; the first one with the best score wins (ties go to staying put). */
const DIRS = [0, -1, 1] as const;

const clampX = (x: number): number => Math.max(PLAYER_W / 2, Math.min(SCREEN_WIDTH - PLAYER_W / 2, x));

/** The x the bot wanders towards when nothing is in the way: the screen centre plus a slow sine wave. */
export const demoRoamX = (elapsed: number): number =>
    SCREEN_WIDTH / 2 + SCREEN_WIDTH * DEMO_ROAM_X_RATIO * Math.sin((2 * Math.PI * elapsed) / DEMO_ROAM_X_PERIOD);

const middleY = (s: Sim): number => s.player.y - PLAYER_H / 2;

/** x where a warning's bullet crosses the player's height (a homing bullet aims at the player). */
function warnThreatX(s: Sim, w: Warn): number {
    if (w.homing) return s.player.x;
    const travel = Math.max(0, (middleY(s) - (s.viewTop - BULLET_R)) / w.vy);
    return w.x + w.vx * travel;
}

/** x where a bullet crosses the player's height at or below the feet (a homing one aims at the player). */
function bulletThreatX(s: Sim, b: Bullet): number {
    if (b.homingLeft !== undefined) return s.player.x;
    const travel = Math.max(0, (middleY(s) - b.y) / b.vy);
    return b.x + b.vx * travel;
}

/** How much a candidate x is in danger from the warnings and bullets in the field. */
function threatPenalty(s: Sim, candX: number): number {
    let penalty = 0;
    const add = (x: number): void => {
        const d = Math.abs(x - candX);
        if (d < DEMO_DODGE_REACH) penalty += (DEMO_DODGE_REACH - d) * DEMO_DODGE_WEIGHT;
    };
    for (const w of s.field.warns) add(warnThreatX(s, w));
    for (const b of s.field.bullets) {
        if (b.y > s.player.y + BULLET_R) continue; // already below the feet
        add(bulletThreatX(s, b));
    }
    return penalty;
}

/** The score of a candidate x: safe first, then near the wander target, then away from the screen edges. */
function scoreCandidate(s: Sim, candX: number, elapsed: number): number {
    let score = -threatPenalty(s, candX);
    const off = Math.max(0, Math.abs(candX - demoRoamX(elapsed)) - DEMO_ROAM_DEADZONE);
    score -= (off / SCREEN_WIDTH) * DEMO_ROAM_WEIGHT;
    const edge = Math.min(candX - PLAYER_W / 2, SCREEN_WIDTH - PLAYER_W / 2 - candX);
    if (edge < DEMO_EDGE_MARGIN) score -= (DEMO_EDGE_MARGIN - edge) * DEMO_EDGE_WEIGHT;
    return score;
}

/** The button press: jump on the ground; in the air, build once falling (lock over) below the build line. */
function demoAction(s: Sim): number {
    const p = s.player;
    if (p.onGround) return 1;
    const low = p.y - s.viewTop >= s.height * DEMO_BUILD_Y_RATIO;
    return low && p.vy >= 0 && p.lock <= 0 ? 1 : 0;
}

/** This frame's input from the current sim and the demo clock `elapsed` (seconds; read only). */
export function decideDemoInput(s: Sim, elapsed = 0): DemoInput {
    let dir = 0;
    let best = -Infinity;
    for (const candidate of DIRS) {
        const candX = clampX(s.player.x + candidate * MOVE_SPEED * DEMO_MOVE_LOOKAHEAD);
        const value = scoreCandidate(s, candX, elapsed);
        if (value > best) {
            best = value;
            dir = candidate;
        }
    }
    return { dir, actions: demoAction(s) };
}
