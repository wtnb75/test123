// State of one run (pure; no Phaser).
import { BALL_START, BLOCK_TOP, COLS, PLAYER_H, RESPAWN_DELAY, ROWS, SCREEN_WIDTH } from '../params';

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
    blocks: boolean[][];
    player: Player;
    balls: Ball[];
    paddleX: number;
    time: number;
    /** Simulation steps so far; whole seconds are counted from this, free of float drift. */
    steps: number;
    stepOvers: number;
    stomps: number;
    result: 'hit' | 'clear' | null;
}

export interface Input {
    left: boolean;
    right: boolean;
    jump: boolean;
}

export type GameEvent = 'jump' | 'stomp' | 'stepOver';

/** A number in [0, 1). */
export type Rng = () => number;

export function waitingBall(): Ball {
    return { x: 0, y: 0, vx: 0, vy: 0, wait: RESPAWN_DELAY, side: 0, counted: false, stomped: false };
}

export function createState(): State {
    return {
        blocks: Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => true)),
        player: { x: SCREEN_WIDTH / 2, y: BLOCK_TOP - PLAYER_H / 2, vy: 0, onGround: true, jumping: false },
        balls: Array.from({ length: BALL_START }, waitingBall),
        paddleX: SCREEN_WIDTH / 2,
        time: 0,
        steps: 0,
        stepOvers: 0,
        stomps: 0,
        result: null,
    };
}
