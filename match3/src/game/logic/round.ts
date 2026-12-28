// One play's state: the board, the moves left and the score (docs/spec.md "ルール"). Pure: the Scene animates
// the steps this returns; nothing here knows about Phaser or time.
import { BOARD_MAX_TRIES, BONUS_PER_EXTRA_GEM, COLORS, COLS, ROWS, SCORE_PER_GEM, SHUFFLE_MAX_TRIES } from '../params';
import {
    type Added,
    type Board,
    type Fall,
    type Kind,
    type Kinds,
    type Partners,
    type Pos,
    type Rng,
    type SlideDir,
    RAINBOW,
    canSwap,
    collapse,
    createBoard,
    findMatches,
    hasMove,
    inBoard,
    normalKinds,
    refill,
    samePos,
    shuffleBoard,
    slideDest,
    slideLine,
    swapCells,
    swapPartners,
    oppositeSlide,
} from './board';
import { scoreFor } from './score';
import { STAGES, afterTurn, type StageDef } from './stages';
import { applyFalls, planClear, type ClearPlan, type Spawn } from './special';

/** One clear → fall → refill round of a chain. */
export interface Step {
    /** 1-based position in the chain of this swap. */
    chain: number;
    /** Stones that vanish. */
    cleared: Pos[];
    /** Special stones that appear (at a cell whose stone stays on the board). */
    spawned: Spawn[];
    /** Stones that count for the points: `cleared` plus the stones that turn into special stones. */
    count: number;
    gain: number;
    falls: Fall[];
    added: Added[];
}

/** After a turn: carry on (`idle` / `shuffle`), the moves ran out below the goal (`ending`), or a stage / the game was cleared. */
export type NextState = 'idle' | 'shuffle' | 'ending' | 'stageClear' | 'allClear';

export interface RoundOptions {
    stages?: readonly StageDef[];
    /** 0-based index of the stage this Round plays. */
    index?: number;
    /** The score carried over from the earlier stages. */
    score?: number;
    /** The board the cleared stage ended on: its special stones carry over (docs/spec/special-gems.md). */
    carry?: { board: Board; kinds: Kinds };
}

export type SwapOutcome = { accepted: false } | { accepted: true; steps: Step[]; next: NextState };

/** A special stone of a carried board. */
interface Carried extends Pos {
    color: number;
    kind: Kind;
}

/** The special stones of `carry`, in board order. */
function carriedStones(carry: { board: Board; kinds: Kinds }): Carried[] {
    const out: Carried[] = [];
    for (let r = 0; r < carry.kinds.length; r++) {
        for (let c = 0; c < carry.kinds[r].length; c++) {
            const kind = carry.kinds[r][c];
            if (kind !== 'normal') out.push({ r, c, color: carry.board[r][c] ?? RAINBOW, kind });
        }
    }
    return out;
}

/** Swaps two cells' stones, kinds included. */
function swapAt(board: Board, kinds: Kinds, a: Pos, b: Pos): void {
    swapCells(board, a, b);
    const kind = kinds[a.r][a.c];
    kinds[a.r][a.c] = kinds[b.r][b.c];
    kinds[b.r][b.c] = kind;
}

/**
 * Moves the carried stone at `cause` to the nearest normal cell (Manhattan distance) where neither cell is in a
 * match afterwards, so the cause's match is gone and no new one appears. Returns false when no cell works.
 */
function relocateCarried(board: Board, kinds: Kinds, cause: Pos): boolean {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const cells: Pos[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if ((r === cause.r && c === cause.c) || kinds[r][c] !== 'normal') continue;
            cells.push({ r, c });
        }
    }
    const distance = (p: Pos) => Math.abs(p.r - cause.r) + Math.abs(p.c - cause.c);
    cells.sort((a, b) => distance(a) - distance(b) || a.r - b.r || a.c - b.c);
    for (const dest of cells) {
        swapAt(board, kinds, cause, dest);
        const clash = findMatches(board).some((p) => samePos(p, cause) || samePos(p, dest));
        if (!clash) return true;
        swapAt(board, kinds, cause, dest);
    }
    return false;
}

/**
 * Resolves the matches made by carried special stones: one carried stone of each match moves to a nearby cell
 * (other carried stones still take part). Returns true once the board has no match.
 */
function settleCarried(board: Board, kinds: Kinds): boolean {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    for (let guard = 0; guard <= rows * cols; guard++) {
        const matches = findMatches(board);
        if (matches.length === 0) return true;
        const matched = new Set(matches.map((p) => p.r * cols + p.c));
        let cause: Pos | null = null;
        for (let r = 0; r < rows && !cause; r++) {
            for (let c = 0; c < cols && !cause; c++) {
                if (kinds[r][c] !== 'normal' && matched.has(r * cols + c)) cause = { r, c };
            }
        }
        if (!cause || !relocateCarried(board, kinds, cause)) return false;
    }
    return false;
}

/** A new board for the next stage: fresh normal stones, with `carried` special stones on their old cells. */
function buildCarriedBoard(
    rng: Rng,
    partners: Partners,
    slide: boolean,
    carried: readonly Carried[],
): { board: Board; kinds: Kinds } {
    let board: Board = [];
    let kinds: Kinds = [];
    for (let attempt = 0; attempt < BOARD_MAX_TRIES; attempt++) {
        board = createBoard(ROWS, COLS, COLORS, rng, partners, slide);
        kinds = normalKinds(ROWS, COLS);
        for (const s of carried) {
            board[s.r][s.c] = s.color;
            kinds[s.r][s.c] = s.kind;
        }
        if (settleCarried(board, kinds) && hasMove(board, partners, slide, kinds)) break;
    }
    return { board, kinds };
}

export class Round {
    readonly board: Board;
    /** The kind of every stone (docs/spec/special-gems.md), laid out like `board`. */
    readonly kinds: Kinds;
    moves: number;
    score: number;
    private readonly stages: readonly StageDef[];
    private readonly index: number;

    constructor(private readonly rng: Rng, options: RoundOptions = {}) {
        this.stages = options.stages ?? STAGES;
        this.index = options.index ?? 0;
        this.moves = this.stage.moves;
        this.score = options.score ?? 0;
        const carried = options.carry ? carriedStones(options.carry) : [];
        if (carried.length > 0) {
            const built = buildCarriedBoard(rng, this.partners, this.isSlide, carried);
            this.board = built.board;
            this.kinds = built.kinds;
        } else {
            this.board = createBoard(ROWS, COLS, COLORS, rng, this.partners, this.isSlide);
            this.kinds = normalKinds(ROWS, COLS);
        }
    }

    private get stage(): StageDef {
        return this.stages[this.index];
    }

    /** Whether this stage slides a whole row or column instead of swapping two stones. */
    get isSlide(): boolean {
        return this.stage.slide === true;
    }

    /** The swap rule of this stage: who may swap with whom. */
    get partners(): Partners {
        return this.stage.swapPartners ?? swapPartners;
    }

    /** The goal score of this stage. */
    get goal(): number {
        return this.stage.goal;
    }

    /** 1-based number of this stage (for the HUD). */
    get stageNumber(): number {
        return this.index + 1;
    }

    /**
     * Swaps two stones. With no match (and no colour stone in the swap) the board is left as it was (accepted:
     * false, no move used). Otherwise a move is used and the whole chain is played out on the board; the Scene
     * replays `steps`.
     */
    swap(a: Pos, b: Pos): SwapOutcome {
        if (this.isSlide || this.moves <= 0 || !canSwap(a, b, ROWS, COLS, this.partners)) {
            return { accepted: false };
        }
        this.swapStones(a, b);
        const first = planClear(this.board, this.kinds, [a, b], this.rng);
        if (!first) {
            this.swapStones(a, b);
            return { accepted: false };
        }
        this.moves--;
        const steps = this.resolve(first);
        return { accepted: true, steps, next: this.nextState() };
    }

    /**
     * Slides the row or column of `from` one cell in `dir` (docs/spec/column-slide.md). Accepted when the
     * slide makes a match, or when the grabbed stone is a colour stone; otherwise the board goes back.
     */
    slide(from: Pos, dir: SlideDir): SwapOutcome {
        if (!this.isSlide || this.moves <= 0 || !inBoard(from, ROWS, COLS)) return { accepted: false };
        const grabbedRainbow = this.board[from.r][from.c] === RAINBOW;
        slideLine(this.board, from, dir, this.kinds);
        const dest = slideDest(from, dir, ROWS, COLS);
        const swapped = grabbedRainbow ? [dest, slideDest(dest, dir, ROWS, COLS)] : [dest];
        const first = planClear(this.board, this.kinds, swapped, this.rng);
        if (!first) {
            slideLine(this.board, from, oppositeSlide(dir), this.kinds);
            return { accepted: false };
        }
        this.moves--;
        const steps = this.resolve(first);
        return { accepted: true, steps, next: this.nextState() };
    }

    /** Rearranges a stuck board. Returns true when it had to be built anew. */
    reshuffle(): boolean {
        return shuffleBoard(this.board, COLORS, this.rng, SHUFFLE_MAX_TRIES, this.kinds, this.partners, this.isSlide);
    }

    private swapStones(a: Pos, b: Pos) {
        swapCells(this.board, a, b);
        const kind = this.kinds[a.r][a.c];
        this.kinds[a.r][a.c] = this.kinds[b.r][b.c];
        this.kinds[b.r][b.c] = kind;
    }

    private nextState(): NextState {
        const end = afterTurn(this.stages, this.index, this.score, this.moves);
        if (end === 'fail') return 'ending';
        if (end !== 'continue') return end;
        return hasMove(this.board, this.partners, this.isSlide, this.kinds) ? 'idle' : 'shuffle';
    }

    private resolve(first: ClearPlan): Step[] {
        const steps: Step[] = [];
        let plan: ClearPlan | null = first;
        for (let chain = 1; plan; chain++) {
            const { cleared, spawned, count } = plan;
            const gain = scoreFor(count, chain, SCORE_PER_GEM, BONUS_PER_EXTRA_GEM);
            this.score += gain;
            for (const p of cleared) {
                this.board[p.r][p.c] = null;
                this.kinds[p.r][p.c] = 'normal';
            }
            for (const s of spawned) {
                this.board[s.r][s.c] = s.color;
                this.kinds[s.r][s.c] = s.kind;
            }
            const falls = collapse(this.board);
            applyFalls(this.kinds, falls);
            const added = refill(this.board, COLORS, this.rng);
            steps.push({ chain, cleared, spawned, count, gain, falls, added });
            plan = planClear(this.board, this.kinds, [], this.rng);
        }
        return steps;
    }
}
