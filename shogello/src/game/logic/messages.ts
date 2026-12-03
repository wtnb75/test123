import { MOVE_LIMIT } from '../params';
import { countPieces } from './board';
import type { GameState, Outcome } from './rules';

export interface HudLines {
    pieces: string;
    turn: string;
    /** The turn line is drawn in the highlight colour: only on the player's turn while the game goes on. */
    turnHighlight: boolean;
    stones: string;
}

/** The three HUD lines (docs/spec.md "Game のレイアウト"). */
export function hudLines(state: GameState): HudLines {
    const mine = countPieces(state.board, 0);
    const theirs = countPieces(state.board, 1);
    const who = state.outcome ? '' : state.turn === 0 ? 'あなたの番' : 'CPU の番';
    return {
        pieces: `あなた ${mine}  vs  CPU ${theirs}`,
        turn: `${state.plies}/${MOVE_LIMIT} 手  ${who}`.trimEnd(),
        turnHighlight: state.outcome === null && state.turn === 0,
        stones: `持ち石  あなた ${state.stock[0]} / CPU ${state.stock[1]}`,
    };
}

export interface ResultTexts {
    winner: string;
    reason: string;
    counts: string;
    plies: string;
}

export function winnerText(outcome: Outcome): string {
    if (outcome.winner === 'draw') return '引き分け';
    return outcome.winner === 0 ? 'あなたの勝ち' : 'CPU の勝ち';
}

/** The end message shown under the board while the Game waits to move to Result. */
export const endMessage = winnerText;

export function reasonText(outcome: Outcome, mine: number, theirs: number): string {
    if (outcome.reason === 'limit') return `手数制限（${mine} 対 ${theirs}）`;
    const won = outcome.winner === 0;
    if (outcome.reason === 'king') return won ? '王を寝返らせた' : '王を寝返らされた';
    if (outcome.reason === 'taken') return won ? '王を取った' : '王を取られた';
    return won ? '相手に動かせる駒がない' : 'あなたに動かせる駒がない';
}

export function resultTexts(state: GameState): ResultTexts {
    const outcome = state.outcome!;
    const mine = countPieces(state.board, 0);
    const theirs = countPieces(state.board, 1);
    return {
        winner: winnerText(outcome),
        reason: reasonText(outcome, mine, theirs),
        counts: `あなた ${mine} / CPU ${theirs}`,
        plies: `${state.plies} 手`,
    };
}
