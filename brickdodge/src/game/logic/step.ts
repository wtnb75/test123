// One fixed simulation step and the score it leads to (pure; no Phaser).
import {
    BLOCK_BOTTOM,
    ESCAPE_POINTS,
    FIXED_STEP,
    PLAYER_H,
    STEP_OVER_POINTS,
    STOMP_POINTS,
    SURVIVAL_POINTS,
} from '../params';
import { ballCount, moveBall } from './balls';
import { resolveContacts } from './contacts';
import { movePaddle } from './paddle';
import { movePlayer } from './player';
import { waitingBall, type GameEvent, type Input, type Rng, type State } from './state';

/** Advances the run by `dt` seconds (docs/spec.md "1 ステップの順番"). Does nothing once it has ended. */
export function step(state: State, input: Input, dt: number, rng: Rng): GameEvent[] {
    const events: GameEvent[] = [];
    if (state.result) return events;
    state.time += dt;
    state.steps += 1;
    while (state.balls.length < ballCount(state.time)) state.balls.push(waitingBall());
    movePlayer(state, input, dt, events);
    movePaddle(state, dt);
    for (const ball of state.balls) moveBall(ball, state, dt, rng);
    resolveContacts(state, events);
    if (!state.result && state.player.y - PLAYER_H / 2 > BLOCK_BOTTOM) state.result = 'clear';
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
    const escape = state.result === 'clear' ? ESCAPE_POINTS : 0;
    return { survival, stepOver, stomp, escape, total: survival + stepOver + stomp + escape };
}
