// What the result area shows for a finished game.
import { BLACK, type Color } from './rules';

export type ResultDisplay =
    | { kind: 'text'; text: string }
    | { kind: 'stone'; color: Color; text: 'WIN' };

/** CPU games keep the win/lose words; two-player games show the winner's stone and WIN. */
export const resultFor = (result: Color | 'draw', twoPlayers: boolean): ResultDisplay => {
    if (result === 'draw') return { kind: 'text', text: 'DRAW' };
    if (twoPlayers) return { kind: 'stone', color: result, text: 'WIN' };
    return { kind: 'text', text: result === BLACK ? 'YOU WIN' : 'YOU LOSE' };
};
