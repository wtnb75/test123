// One fixed simulation step and the score it leads to (pure; no Phaser).
import {
    BLOCK_BOTTOM,
    ESCAPE_POINTS,
    FIXED_STEP,
    PLAYER_H,
    SCREEN_WIDTH,
    STEP_OVER_POINTS,
    STOMP_POINTS,
    SURVIVAL_POINTS,
} from '../params';
import { ballCount, moveBall } from './balls';
import { resolveContacts } from './contacts';
import { movePaddle } from './paddle';
import { movePlayer } from './player';
import { STAGE_COUNT, stageBallCount, stageBlocks, stageTop } from './stages';
import { waitingBall, type GameEvent, type Input, type Rng, type State } from './state';

/** Moves the run to the given stage: its board, the player on top, the paddle in the middle, its start balls waiting. */
function enterStage(state: State, stage: number): void {
    state.stage = stage;
    state.stageTime = 0;
    state.blocks = stageBlocks(stage);
    state.player = { x: SCREEN_WIDTH / 2, y: stageTop(stage) - PLAYER_H / 2, vy: 0, onGround: true, jumping: false };
    state.paddleX = SCREEN_WIDTH / 2;
    state.balls = Array.from({ length: stageBallCount(stage) }, waitingBall);
}

/** Advances the run by `dt` seconds (docs/spec.md "1 ステップの順番"). Does nothing once it has ended. */
export function step(state: State, input: Input, dt: number, rng: Rng): GameEvent[] {
    const events: GameEvent[] = [];
    if (state.result) return events;
    state.time += dt;
    state.stageTime += dt;
    state.steps += 1;
    while (state.balls.length < ballCount(state.stage, state.stageTime)) state.balls.push(waitingBall());
    movePlayer(state, input, dt, events);
    movePaddle(state, dt);
    for (const ball of state.balls) moveBall(ball, state, dt, rng);
    resolveContacts(state, events);
    if (!state.result && state.player.y - PLAYER_H / 2 > BLOCK_BOTTOM) {
        state.escapes += 1;
        if (state.stage >= STAGE_COUNT) state.result = 'clear';
        else {
            enterStage(state, state.stage + 1);
            events.push('stageClear');
        }
    }
    return events;
}

export interface Score {
    survival: number;
    stepOver: number;
    stomp: number;
    escape: number;
    total: number;
}

export function score(state: State): Score {
    const survival = Math.floor(state.steps / Math.round(1 / FIXED_STEP)) * SURVIVAL_POINTS;
    const stepOver = state.stepOvers * STEP_OVER_POINTS;
    const stomp = state.stomps * STOMP_POINTS;
    const escape = state.escapes * ESCAPE_POINTS;
    return { survival, stepOver, stomp, escape, total: survival + stepOver + stomp + escape };
}
