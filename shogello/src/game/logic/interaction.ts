import { type Board, type Cell, type Owner } from './board';
import { dropsOf, type Move, movesOf } from './moves';

/** The player's input phases within their own turn (docs/spec.md "Game の状態"). */
export type Phase = 'idle' | 'selected' | 'stone' | 'promote';

export interface Interaction {
    phase: Phase;
    /** The selected piece (phase `selected` and `promote`). */
    from: Cell | null;
    /** Highlighted destinations: the piece's moves (`selected`) or the stone placements (`stone`). */
    targets: readonly Move[];
    /** The two moves (promote / not) waiting for a choice (phase `promote`). */
    pending: readonly Move[];
}

export const IDLE: Interaction = { phase: 'idle', from: null, targets: [], pending: [] };

export type Input =
    /** A tap / Enter on a board cell. */
    | { kind: 'cell'; cell: Cell }
    /** A tap outside the board and the buttons (HUD, margins). */
    | { kind: 'away' }
    /** The stone button / S key. */
    | { kind: 'stone' }
    /** Esc. */
    | { kind: 'cancel' }
    /** One of the two promotion buttons. */
    | { kind: 'choose'; promote: boolean };

export interface Step {
    next: Interaction;
    /** The move the input completed, if any. */
    commit: Move | null;
}

/** What the side to move sees when deciding. */
export interface View {
    board: Board;
    /** Stones in that side's hand. */
    stock: number;
    /** Whose turn it is; defaults to the player (0). Review passes the side to move. */
    owner?: Owner;
}

const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

const sideOf = (view: View): Owner => view.owner ?? 0;

/** Whether the stone button can be pressed: a stone is left and there is a cell where it would flip something. */
export const stoneEnabled = (view: View): boolean => view.stock > 0 && dropsOf(view.board, sideOf(view)).length > 0;

function selectPiece(view: View, cell: Cell): Interaction | null {
    const p = view.board[cell.y][cell.x];
    if (!p || p.owner !== sideOf(view)) return null;
    const targets = movesOf(view.board, cell.x, cell.y);
    return targets.length > 0 ? { phase: 'selected', from: cell, targets, pending: [] } : null;
}

function enterStone(view: View): Interaction {
    return { phase: 'stone', from: null, targets: dropsOf(view.board, sideOf(view)), pending: [] };
}

function tapDestination(cur: Interaction, cell: Cell): Step {
    const options = cur.targets.filter((m) => same(m.to, cell));
    if (options.length === 1) return { next: IDLE, commit: options[0] };
    // Two options: promote or not. Keep the piece selected so the board still shows it.
    return { next: { phase: 'promote', from: cur.from, targets: [], pending: options }, commit: null };
}

/** One player input against the current phase; pure, so every transition can be checked without a Scene. */
export function step(cur: Interaction, input: Input, view: View): Step {
    const stay: Step = { next: cur, commit: null };
    const idle: Step = { next: IDLE, commit: null };
    switch (cur.phase) {
        case 'promote': {
            if (input.kind === 'choose') {
                const move = cur.pending.find((m) => m.promote === input.promote);
                return move ? { next: IDLE, commit: move } : idle;
            }
            return idle; // anything else cancels the move
        }
        case 'idle':
        case 'selected':
        case 'stone': {
            if (input.kind === 'choose') return stay;
            if (input.kind === 'away' || input.kind === 'cancel') return cur.phase === 'idle' ? stay : idle;
            if (input.kind === 'stone') {
                if (cur.phase === 'stone') return idle;
                return stoneEnabled(view) ? { next: enterStone(view), commit: null } : stay;
            }
            const cell = input.cell;
            if (cur.phase !== 'idle' && cur.targets.some((m) => same(m.to, cell))) return tapDestination(cur, cell);
            if (cur.phase === 'selected' && cur.from && same(cur.from, cell)) return idle;
            const picked = selectPiece(view, cell);
            if (picked) return { next: picked, commit: null };
            return cur.phase === 'idle' ? stay : idle;
        }
    }
}
