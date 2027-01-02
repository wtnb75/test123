// Two-player mode: two people take turns on one screen with the same rules as the CPU game.
import { CPU, PLAYER, type Result, type State } from './rules';

/** Whether the board accepts the input of the side to move: in two-player mode both sides are people. */
export const isHumanTurn = (state: State, twoPlayer: boolean): boolean =>
    !state.result && (twoPlayer || state.turn === PLAYER);

/** Whether the CPU moves on its own after the previous move: never in two-player mode. */
export const cpuMoves = (state: State, twoPlayer: boolean): boolean =>
    !twoPlayer && !state.result && state.turn === CPU;

export type ResultLabel = 'WIN' | 'LOSE' | 'DRAW';

/** `WIN` / `LOSE` is from the player's side in the CPU game; for two people the winner's mark tells who won. */
export const resultLabel = (result: Exclude<Result, null>, twoPlayer: boolean): ResultLabel =>
    result === 'draw' ? 'DRAW' : twoPlayer || result === PLAYER ? 'WIN' : 'LOSE';
