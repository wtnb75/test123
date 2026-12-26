// The stages (docs/spec/stages.md): each has a goal score and its own moves. Pure; the Scene only switches.
import { MOVES } from '../params';
import { type Partners, diagonalPartners, knightPartners } from './board';

export interface StageDef {
    /** The score (carried over from the earlier stages) to reach before the moves run out. */
    goal: number;
    moves: number;
    /** The swap rule of this stage; the neighbours (`swapPartners` in board.ts) when left out. */
    swapPartners?: Partners;
    /** A slide stage: a move slides a whole row or column one cell (docs/spec/column-slide.md). */
    slide?: true;
}

export const STAGES: readonly StageDef[] = [
    { goal: 1500, moves: MOVES },
    { goal: 3300, moves: 25 },
    { goal: 5000, moves: 20 },
    { goal: 7500, moves: 20, swapPartners: diagonalPartners },
    { goal: 10000, moves: 20, swapPartners: diagonalPartners },
    { goal: 12500, moves: 20, swapPartners: diagonalPartners },
    { goal: 15800, moves: 20, swapPartners: knightPartners },
    { goal: 18900, moves: 20, swapPartners: knightPartners },
    { goal: 22200, moves: 20, swapPartners: knightPartners },
    { goal: 24900, moves: 20, slide: true },
    { goal: 27900, moves: 20, slide: true },
    { goal: 30600, moves: 20, slide: true },
];

/** What follows a finished turn: stage cleared, whole game cleared, moves out below the goal, or carry on. */
export type TurnEnd = 'stageClear' | 'allClear' | 'fail' | 'continue';

/** The goal wins over running out of moves (a goal reached with the last move is a clear). */
export function afterTurn(stages: readonly StageDef[], index: number, score: number, moves: number): TurnEnd {
    if (score >= stages[index].goal) return index >= stages.length - 1 ? 'allClear' : 'stageClear';
    return moves <= 0 ? 'fail' : 'continue';
}
