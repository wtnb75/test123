// State of one run (pure; no Phaser).
import { PLAYER_H, RESPAWN_DELAY, SCREEN_WIDTH } from '../params';
import type { Block } from './blocks';
import { stageBallCount, stageBlocks, stageTop } from './stages';

export interface Ball {
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** Seconds until the ball is served; 0 or less means it is in play. */
    wait: number;
    /** Which side of the player's center the ball was last seen on (-1, 0 unknown, 1). */
    side: number;
    /** Already stepped over during this airtime. */
    counted: boolean;
    /** Stomped during this airtime, so it gives no step-over bonus. */
    stomped: boolean;
}

export interface Player {
    x: number;
    y: number;
    vy: number;
    onGround: boolean;
    /** In the air after a jump or a stomp (not after just walking off a block). */
    jumping: boolean;
}

export interface State {
    /** Current stage, 1..STAGE_COUNT. */
    stage: number;
    blocks: Block[][];
    player: Player;
    balls: Ball[];
    paddleX: number;
    /** Seconds since the run began (kept across stages). */
    time: number;
    /** Seconds since the current stage began; ball speed and count grow with this. */
    stageTime: number;
    /** Simulation steps so far; whole seconds are counted from this, free of float drift. */
    steps: number;
    stepOvers: number;
    stomps: number;
    /** Stages escaped so far, 0..STAGE_COUNT (kept across stages). */
    escapes: number;
    result: 'hit' | 'clear' | null;
}

export interface Input {
    left: boolean;
    right: boolean;
    jump: boolean;
}

export type GameEvent = 'jump' | 'stomp' | 'stepOver' | 'stageClear';

/** A number in [0, 1). */
export type Rng = () => number;

export function waitingBall(): Ball {
    return { x: 0, y: 0, vx: 0, vy: 0, wait: RESPAWN_DELAY, side: 0, counted: false, stomped: false };
}

export function createState(): State {
    return {
        stage: 1,
        blocks: stageBlocks(1),
        player: { x: SCREEN_WIDTH / 2, y: stageTop(1) - PLAYER_H / 2, vy: 0, onGround: true, jumping: false },
        balls: Array.from({ length: stageBallCount(1) }, waitingBall),
        paddleX: SCREEN_WIDTH / 2,
        time: 0,
        stageTime: 0,
        steps: 0,
        stepOvers: 0,
        stomps: 0,
        escapes: 0,
        result: null,
    };
}
