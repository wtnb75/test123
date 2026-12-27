import { countPieces } from './board';
import type { CpuLevel } from './cpu';
import type { Review } from './review';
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
        turn: `${state.plies}/${state.moveLimit} 手  ${who}`.trimEnd(),
        turnHighlight: state.outcome === null && state.turn === 0,
        stones: `持ち石  あなた ${state.stock[0]} / CPU ${state.stock[1]}`,
    };
}

export interface ResultTexts {
    winner: string;
    /** The opponent CPU's strength ("相手: CPU つよい"). */
    level: string;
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

/** The stone button's label while choosing a cell to drop a stone on (fits the 268 px button at FONT_BUTTON). */
export const STONE_MODE_LABEL = 'マスを選ぶ（取消可）';

/** The stone button's label: the stones in hand, or what a tap on the board does in stone mode. */
export const stoneButtonLabel = (stones: number, stoneMode: boolean): string =>
    stoneMode ? STONE_MODE_LABEL : `石を打つ（持ち石 ${stones}）`;

export function reasonText(outcome: Outcome, mine: number, theirs: number): string {
    if (outcome.reason === 'limit') return `手数制限（${mine} 対 ${theirs}）`;
    const won = outcome.winner === 0;
    if (outcome.reason === 'king') return won ? '王を寝返らせた' : '王を寝返らされた';
    if (outcome.reason === 'taken') return won ? '王を取った' : '王を取られた';
    return won ? '相手に動かせる駒がない' : 'あなたに動かせる駒がない';
}

const LEVEL_NAMES: Record<CpuLevel, string> = {
    weak: 'よわい',
    normal: 'ふつう',
    strong: 'つよい',
};

/** The opponent line on Result: the CPU's strength for this game. */
export const opponentLine = (level: CpuLevel): string => `相手: CPU ${LEVEL_NAMES[level]}`;

export function resultTexts(state: GameState, level: CpuLevel): ResultTexts {
    const outcome = state.outcome!;
    const mine = countPieces(state.board, 0);
    const theirs = countPieces(state.board, 1);
    return {
        winner: winnerText(outcome),
        level: opponentLine(level),
        reason: reasonText(outcome, mine, theirs),
        counts: `あなた ${mine} / CPU ${theirs}`,
        plies: `${state.plies} 手`,
    };
}

export interface ReviewLines {
    /** e.g. "3 手目 / 本譜 57 手"; in a branch it ends with "（分岐）". */
    progress: string;
    /** The progress line is highlighted while a branch is shown. */
    progressHighlight: boolean;
    /** Whose turn (or the winner) and both sides' stones in hand. */
    status: string;
    /** The status line is highlighted on the player's turn and after the game has ended. */
    statusHighlight: boolean;
}

/** The two information lines of the Review Scene (docs/spec/review.md). */
export function reviewLines(review: Review): ReviewLines {
    const state = review.state;
    const branching = review.branch.length > 0;
    const who = state.outcome ? winnerText(state.outcome) : state.turn === 0 ? 'あなたの番' : 'CPU の番';
    return {
        progress: `${state.plies} 手目 / 本譜 ${review.record.length} 手${branching ? '（分岐）' : ''}`,
        progressHighlight: branching,
        status: `${who}\u3000持ち石 あなた ${state.stock[0]} / CPU ${state.stock[1]}`,
        statusHighlight: state.outcome !== null || state.turn === 0,
    };
}
