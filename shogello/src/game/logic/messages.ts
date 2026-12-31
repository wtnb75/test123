import { countPieces, type Owner } from './board';
import type { CpuLevel } from './cpu';
import type { GameMode } from './mode';
import type { Review } from './review';
import type { GameState, Outcome } from './rules';

/** The marks of the two sides in a hotseat game: first player (bottom) and second player (top). */
export const SENTE_MARK = '▲';
export const GOTE_MARK = '△';

/** The mark of a side in a hotseat game (owner 0 = first player, owner 1 = second player). */
export const sideMark = (owner: Owner): string => (owner === 0 ? SENTE_MARK : GOTE_MARK);

export interface HudLines {
    pieces: string;
    turn: string;
    /** The turn line is drawn in the highlight colour: only on the player's turn while the game goes on. */
    turnHighlight: boolean;
    stones: string;
}

/** The three HUD lines (docs/spec.md "Game のレイアウト", docs/spec/hotseat.md for the marks). */
export function hudLines(state: GameState, mode: GameMode = 'cpu'): HudLines {
    const mine = countPieces(state.board, 0);
    const theirs = countPieces(state.board, 1);
    if (mode === 'hotseat') {
        const who = state.outcome ? '' : sideMark(state.turn);
        return {
            pieces: `${SENTE_MARK} ${mine}  vs  ${GOTE_MARK} ${theirs}`,
            turn: `${state.plies}/${state.moveLimit} 手  ${who}`.trimEnd(),
            turnHighlight: state.outcome === null,
            stones: `持ち石  ${SENTE_MARK} ${state.stock[0]} / ${GOTE_MARK} ${state.stock[1]}`,
        };
    }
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
    /** The opponent CPU's strength ("相手: CPU つよい"); empty in a hotseat game. */
    level: string;
    reason: string;
    counts: string;
    plies: string;
}

export function winnerText(outcome: Outcome, mode: GameMode = 'cpu'): string {
    if (outcome.winner === 'draw') return '引き分け';
    if (mode === 'hotseat') return `${sideMark(outcome.winner)}の勝ち`;
    return outcome.winner === 0 ? 'あなたの勝ち' : 'CPU の勝ち';
}

/** The end message shown under the board while the Game waits to move to Result. */
export const endMessage = winnerText;

/** The stone button's label while choosing a cell to drop a stone on (fits the 268 px button at FONT_BUTTON). */
export const STONE_MODE_LABEL = 'マスを選ぶ（取消可）';

/** The stone button's label: the stones in hand, or what a tap on the board does in stone mode. */
export const stoneButtonLabel = (stones: number, stoneMode: boolean): string =>
    stoneMode ? STONE_MODE_LABEL : `石を打つ（持ち石 ${stones}）`;

export function reasonText(outcome: Outcome, mine: number, theirs: number, mode: GameMode = 'cpu'): string {
    if (outcome.reason === 'resign') return '投了';
    if (mode === 'hotseat') {
        if (outcome.reason === 'limit') return `手数制限（${SENTE_MARK} ${mine} 対 ${GOTE_MARK} ${theirs}）`;
        if (outcome.reason === 'king') return '王を寝返らせた';
        if (outcome.reason === 'taken') return '王を取った';
        return `${sideMark(outcome.winner === 0 ? 1 : 0)} に動かせる駒がない`;
    }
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

export function resultTexts(state: GameState, level: CpuLevel, mode: GameMode = 'cpu'): ResultTexts {
    const outcome = state.outcome!;
    const mine = countPieces(state.board, 0);
    const theirs = countPieces(state.board, 1);
    const hotseat = mode === 'hotseat';
    return {
        winner: winnerText(outcome, mode),
        level: hotseat ? '' : opponentLine(level),
        reason: reasonText(outcome, mine, theirs, mode),
        counts: hotseat ? `${SENTE_MARK} ${mine} / ${GOTE_MARK} ${theirs}` : `あなた ${mine} / CPU ${theirs}`,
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

/** The two information lines of the Review Scene (docs/spec/review.md, docs/spec/hotseat.md). */
export function reviewLines(review: Review, mode: GameMode = 'cpu'): ReviewLines {
    const state = review.state;
    const branching = review.branch.length > 0;
    const hotseat = mode === 'hotseat';
    const who = state.outcome
        ? winnerText(state.outcome, mode)
        : hotseat
          ? `${sideMark(state.turn)}の番`
          : state.turn === 0
            ? 'あなたの番'
            : 'CPU の番';
    const stones = hotseat
        ? `持ち石 ${SENTE_MARK} ${state.stock[0]} / ${GOTE_MARK} ${state.stock[1]}`
        : `持ち石 あなた ${state.stock[0]} / CPU ${state.stock[1]}`;
    return {
        progress: `${state.plies} 手目 / 本譜 ${review.record.length} 手${branching ? '（分岐）' : ''}`,
        progressHighlight: branching,
        status: `${who}\u3000${stones}`,
        statusHighlight: state.outcome !== null || hotseat || state.turn === 0,
    };
}
