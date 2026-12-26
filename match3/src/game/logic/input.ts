// Pointer and keyboard input rules for the board (docs/spec.md "操作仕様"). Pure: the Scene feeds events in and
// carries out the swap a call returns (if any). Whether input is accepted at all is the Scene's decision.
import { CELL, COLS, CURSOR_START, ROWS, SWIPE_RATIO } from '../params';
import {
    type Partners,
    type Pos,
    type SlideDir,
    type SlideMove,
    canSwap,
    inBoard,
    isDiagonalRule,
    isJumpRule,
    isKnightRule,
    samePos,
    swapPartners,
} from './board';
import type { Rect } from './layout';

/** The cell under a screen point, or null outside the board. */
export function cellAt(x: number, y: number, rect: Rect): Pos | null {
    const c = Math.floor((x - rect.x) / CELL);
    const r = Math.floor((y - rect.y) / CELL);
    return inBoard({ r, c }, ROWS, COLS) ? { r, c } : null;
}

export type SwipeResult = 'pending' | { to: Pos | null };

/**
 * A press that moved: 'pending' until the longer axis moved CELL × SWIPE_RATIO; then the neighbour in that
 * direction (the x axis wins a tie), or `to: null` when it lies outside the board. With a diagonal rule
 * both axes must have moved that far, and the neighbour is the one in the two directions. With a knight
 * rule a move never swaps: it stays 'pending', and `releasePress` decides by where the finger is lifted.
 */
export function swipe(from: Pos, dx: number, dy: number, partners: Partners = swapPartners): SwipeResult {
    if (isKnightRule(partners)) return 'pending';
    const diagonal = isDiagonalRule(partners);
    const moved = diagonal ? Math.min(Math.abs(dx), Math.abs(dy)) : Math.max(Math.abs(dx), Math.abs(dy));
    if (moved < CELL * SWIPE_RATIO) return 'pending';
    const step = { r: Math.sign(dy), c: Math.sign(dx) };
    if (!diagonal) {
        if (Math.abs(dx) >= Math.abs(dy)) step.r = 0;
        else step.c = 0;
    }
    const to = { r: from.r + step.r, c: from.c + step.c };
    return { to: inBoard(to, ROWS, COLS) ? to : null };
}

export interface InputState {
    selected: Pos | null;
    cursor: Pos;
    cursorVisible: boolean;
    /** The last stone touched with a pointer (where the keyboard cursor reappears). */
    lastTouched: Pos | null;
}

export interface InputOutcome {
    state: InputState;
    /** A swap to attempt (success or not decided by the board). */
    swap?: [Pos, Pos];
    /** A slide to attempt (slide stages only; docs/spec/column-slide.md). */
    slide?: SlideMove;
}

export const initialInput = (): InputState => ({
    selected: null,
    cursor: { ...CURSOR_START },
    cursorVisible: false,
    lastTouched: null,
});

/** A tap on a stone: swap with the selected neighbour, otherwise (re)select it. Hides the cursor. */
export function tapStone(state: InputState, pos: Pos, partners: Partners = swapPartners): InputOutcome {
    const base = { ...state, cursorVisible: false, lastTouched: pos };
    if (state.selected && canSwap(state.selected, pos, ROWS, COLS, partners)) {
        return { state: { ...base, selected: null }, swap: [state.selected, pos] };
    }
    return { state: { ...base, selected: pos } };
}

/** A pointer used off the board: it only hides the cursor. */
export const touchOutside = (state: InputState): InputState => ({ ...state, cursorVisible: false });

/** A swipe from `from` (it clears the selection; the swap, if any, is attempted by the caller). */
export const swipeFrom = (state: InputState, from: Pos): InputState => ({
    ...state,
    selected: null,
    cursorVisible: false,
    lastTouched: from,
});

/**
 * Whether a press on `from` has become a drag (knight stages only): the pointer moved CELL × SWIPE_RATIO on
 * the longer axis and is over another cell or off the board (`over` null).
 */
export function isKnightDrag(from: Pos, over: Pos | null, dx: number, dy: number, partners: Partners): boolean {
    if (!isKnightRule(partners)) return false;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < CELL * SWIPE_RATIO) return false;
    return over === null || !samePos(from, over);
}

/**
 * The end of a press that no swipe took. A knight drag swaps with the cell under the pointer when it is a
 * partner and otherwise only clears the selection; anything else is a tap on the pressed stone.
 */
export function releasePress(
    state: InputState,
    from: Pos,
    over: Pos | null,
    dx: number,
    dy: number,
    partners: Partners = swapPartners,
): InputOutcome {
    if (!isKnightDrag(from, over, dx, dy, partners)) return tapStone(state, from, partners);
    const next = swipeFrom(state, from);
    if (!over || !canSwap(from, over, ROWS, COLS, partners)) return { state: next };
    return { state: next, swap: [from, over] };
}

/** The frames shown while a press moves on a knight stage, or null to show the input state as it is. */
export function dragMarkers(
    from: Pos,
    over: Pos | null,
    dx: number,
    dy: number,
    partners: Partners,
): { from: Pos; target: Pos | null } | null {
    if (!isKnightRule(partners) || Math.max(Math.abs(dx), Math.abs(dy)) < CELL * SWIPE_RATIO) return null;
    const target = over && canSwap(from, over, ROWS, COLS, partners) ? over : null;
    return { from, target };
}

const ARROWS: Record<string, { dr: number; dc: number }> = {
    ArrowUp: { dr: -1, dc: 0 },
    ArrowDown: { dr: 1, dc: 0 },
    ArrowLeft: { dr: 0, dc: -1 },
    ArrowRight: { dr: 0, dc: 1 },
};

export const isBoardKey = (key: string): boolean => key in ARROWS || key === ' ' || key === 'Enter' || key === 'Escape';

const clampPos = (p: Pos): Pos => ({
    r: Math.min(Math.max(p.r, 0), ROWS - 1),
    c: Math.min(Math.max(p.c, 0), COLS - 1),
});

/**
 * A key on the board. While the cursor is hidden the key only shows it (on the selected stone, else the last
 * touched one, else CURSOR_START). Then: arrows move the cursor, or swap the selected stone with that neighbour;
 * Space / Enter select (or unselect) the cursor's stone; Escape unselects.
 * With a jump rule (diagonal or knight) the arrows always move the cursor (four arrows cannot name such a
 * partner), and Space / Enter on a partner of the selected stone swaps them.
 */
export function pressKey(state: InputState, key: string, partners: Partners = swapPartners): InputOutcome {
    if (!isBoardKey(key)) return { state };
    if (!state.cursorVisible) {
        const at = state.selected ?? state.lastTouched ?? { ...CURSOR_START };
        return { state: { ...state, cursor: at, cursorVisible: true } };
    }
    if (key === 'Escape') return { state: { ...state, selected: null } };
    const jump = isJumpRule(partners);
    if (key === ' ' || key === 'Enter') {
        const picked = state.selected;
        if (jump && picked && canSwap(picked, state.cursor, ROWS, COLS, partners)) {
            return { state: { ...state, selected: null, cursor: picked }, swap: [picked, state.cursor] };
        }
        const same = state.selected !== null && samePos(state.selected, state.cursor);
        return { state: { ...state, selected: same ? null : { ...state.cursor } } };
    }
    const { dr, dc } = ARROWS[key];
    if (!state.selected || jump) {
        return { state: { ...state, cursor: clampPos({ r: state.cursor.r + dr, c: state.cursor.c + dc }) } };
    }
    const from = state.selected;
    const to = { r: from.r + dr, c: from.c + dc };
    if (!canSwap(from, to, ROWS, COLS, partners)) return { state };
    return { state: { ...state, selected: null, cursor: from }, swap: [from, to] };
}

/**
 * A swipe on a slide stage (docs/spec/column-slide.md): once the longer axis moved CELL × SWIPE_RATIO (the x
 * axis wins a tie), it slides the pressed stone's row or column in that direction. Any edge can slide outward.
 */
export function swipeSlide(from: Pos, dx: number, dy: number): 'pending' | SlideMove {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < CELL * SWIPE_RATIO) return 'pending';
    const dir: SlideDir = ax >= ay ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
    return { from, dir };
}

/** A tap on a slide stage: an orthogonally adjacent tap slides the selected stone's line that way, otherwise selects. */
export function tapSlideStone(state: InputState, pos: Pos): InputOutcome {
    const base = { ...state, cursorVisible: false, lastTouched: pos };
    if (state.selected) {
        const dr = pos.r - state.selected.r;
        const dc = pos.c - state.selected.c;
        if (Math.abs(dr) + Math.abs(dc) === 1) {
            const dir: SlideDir = dr === -1 ? 'up' : dr === 1 ? 'down' : dc === -1 ? 'left' : 'right';
            return { state: { ...base, selected: null }, slide: { from: state.selected, dir } };
        }
    }
    return { state: { ...base, selected: pos } };
}

/**
 * A key on the board on a slide stage: the same cursor and selection rules as the basic stage, and an arrow
 * while a stone is selected slides its row or column that way (there is no edge stop for the slide).
 */
export function pressSlideKey(state: InputState, key: string): InputOutcome {
    if (!isBoardKey(key)) return { state };
    if (!state.cursorVisible) {
        const at = state.selected ?? state.lastTouched ?? { ...CURSOR_START };
        return { state: { ...state, cursor: at, cursorVisible: true } };
    }
    if (key === 'Escape') return { state: { ...state, selected: null } };
    if (key === ' ' || key === 'Enter') {
        const same = state.selected !== null && samePos(state.selected, state.cursor);
        return { state: { ...state, selected: same ? null : { ...state.cursor } } };
    }
    const { dr, dc } = ARROWS[key];
    if (!state.selected) {
        return { state: { ...state, cursor: clampPos({ r: state.cursor.r + dr, c: state.cursor.c + dc }) } };
    }
    const dir: SlideDir = dr === -1 ? 'up' : dr === 1 ? 'down' : dc === -1 ? 'left' : 'right';
    const from = state.selected;
    return { state: { ...state, selected: null, cursor: from }, slide: { from, dir } };
}
