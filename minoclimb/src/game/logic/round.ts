// One attempt at the climb: owns the field, the climber and the single falling mino. Pure logic, no Phaser.
import { P } from '../params';
import { planRandom, type Plan } from './ai';
import { canPlace, clearLines, createGrid, lockPiece, type Grid, type Piece } from './board';
import { hesitates, pieceCrushesBody, pieceCrushesPlayer, stepPiece } from './fall';
import {
    createPlayer, heightOf, reachedGoal, shiftForClears, stepPlayer, type MoveInput, type Player,
} from './player';
import { Crumble } from './crumble';
import { cellsAfterClear } from './effects';
import { shapeCells, type Cell } from './pieces';
import { cellsAfterRise, holeColumn, pushUpForRise, riseDue, riseGrid } from './rising';

/** The pause is cut into this many quarters; each has its own sway step, and the last one always returns. */
const SWAY_QUARTERS = 4;

/** A fixed, repeatable stream (mulberry32): the default sway source, so tests and the demo runs repeat exactly. */
const fixedStream = (seed: number): (() => number) => {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export type RoundStatus = 'playing' | 'cleared' | 'lost';
export type LoseReason = 'crushed' | 'toppedOut';

/** The stacking side's tetris score for `lines` rows cleared at once (5 or more counts as the last entry). */
export const clearScore = (lines: number): number => {
    if (lines <= 0) return 0;
    return P.CLEAR_SCORE[Math.min(lines, P.CLEAR_SCORE.length - 1)];
};

/** What just happened, for the presentation layer (it never has to infer this from the state). */
export type RoundEvent =
    | { kind: 'locked'; cells: Cell[] } // positions after any line clear of the same frame
    | { kind: 'cleared'; rows: number[] } // row indices at the moment of the clear
    // The field moved up one row and a new bottom row came in; the other events of that frame are given
    // in the risen field's coordinates.
    | { kind: 'risen'; hole: number };

export type Flow =
    | { kind: 'wait'; timer: number }
    | { kind: 'telegraph'; plan: Plan; t: number }
    | { kind: 'drop'; piece: Piece; plan: Plan };

export interface RoundOptions {
    /** False turns the stuck-crumble off (a baseline for tests); the game always leaves it on. */
    crumble?: boolean;
    /** False turns the hesitating drop off (the baseline of docs/spec.md's hesitation measurements); the game leaves it on. */
    hesitate?: boolean;
    /**
     * False restores the old rule for a falling mino (any overlap crushes, its sides are no walls): the baseline of
     * docs/spec/falling-side-wall.md's measurements. The game leaves it on.
     */
    sideWall?: boolean;
    /**
     * The random source of the pause's sway, apart from the field's, so a sway never changes the mino sequence.
     * The game passes Math.random; by default it is a fixed stream, so tests and the demo runs repeat.
     */
    swayRng?: () => number;
    /** True from stage 2 on: a row rises from below every RISE_INTERVAL seconds (docs/spec/rising.md). Off by default. */
    rising?: boolean;
    /** The random source of the rising row's hole column, apart from the field's. The game passes Math.random. */
    riseRng?: () => number;
    /** The telegraph time of this round in seconds (docs/spec.md "difficulty"); defaults to TELEGRAPH_TIME. */
    telegraphTime?: number;
    /** The landing AI's mistake probability of this round (docs/spec.md "difficulty"); defaults to AI_MISTAKE_RATE. */
    aiMistakeRate?: number;
}

export class Round {
    readonly grid: Grid = createGrid();
    /** The sealed-in timer and the blinking wall cell (docs/spec/stuck-crumble.md). */
    readonly crumble = new Crumble();
    player: Player = createPlayer();
    flow: Flow = { kind: 'wait', timer: P.SPAWN_DELAY };
    status: RoundStatus = 'playing';
    loseReason: LoseReason | null = null;
    /** Events not yet read by the presentation layer; drain with `drainEvents`. */
    private readonly events: RoundEvent[] = [];
    /** Highest HUD height reached in any frame, airborne or not. */
    maxHeight = 0;
    /** The stacking side's tetris score: rows cleared at once score 100 / 300 / 500 / 800 (display only). */
    score = 0;
    /** The column kept open by the landing AI: the left or right edge, fixed for the round. */
    readonly wellCol: number;
    /**
     * The landing of the mino after the falling one, worked out when the fall starts (docs/spec.md "lookahead").
     * Null outside a fall, and for a mino whose fall tops the field out. Display only: it never feeds back into play.
     */
    next: Plan | null = null;

    private readonly crumbleEnabled: boolean;
    private readonly hesitateEnabled: boolean;
    private readonly sideWall: boolean;
    private readonly swayRng: () => number;
    private readonly riseRng: () => number;
    /** How long a mino hovers before it drops (TELEGRAPH_TIME unless a difficulty sets it). */
    private readonly telegraphTime: number;
    /** The probability the landing AI makes a mistake (AI_MISTAKE_RATE unless a difficulty sets it). */
    private readonly aiMistakeRate: number;
    /** Whether rows rise in this round (stage 2 and later). */
    readonly rising: boolean;
    /** Seconds on the rise timer: from the start of the round or the last rise (counted only while `rising`). */
    riseElapsed = 0;
    /** Seconds left of the current hesitation pause (0 when the mino is not paused). */
    private hold = 0;
    /** True once the current falling mino has used its one hesitation. */
    private hesitated = false;
    /** The sway step (in units of HESITATE_SWAY, -1 / 0 / +1) of each quarter of the current pause. */
    private sway: number[] = [];
    /** Numbers already drawn from `rng` for the preview, not yet used by a real plan (the stream keeps its order). */
    private readonly drawn: number[] = [];

    constructor(private readonly rng: () => number, options: RoundOptions = {}) {
        this.wellCol = rng() < 0.5 ? 0 : P.COLS - 1;
        this.crumbleEnabled = options.crumble ?? true;
        this.hesitateEnabled = options.hesitate ?? true;
        this.sideWall = options.sideWall ?? true;
        this.swayRng = options.swayRng ?? fixedStream(1);
        this.riseRng = options.riseRng ?? fixedStream(2);
        this.rising = options.rising ?? false;
        this.telegraphTime = options.telegraphTime ?? P.TELEGRAPH_TIME;
        this.aiMistakeRate = options.aiMistakeRate ?? P.AI_MISTAKE_RATE;
    }

    /** Hands the pending events to `handle`, oldest first, and forgets them. */
    drainEvents(handle: (event: RoundEvent) => void): void {
        for (const event of this.events) handle(event);
        this.events.length = 0;
    }

    get height(): number {
        return heightOf(this.player);
    }

    /** Advances one frame. Does nothing once the round has ended. */
    step(dtRaw: number, input: MoveInput): void {
        if (this.status !== 'playing') return;
        const dt = Math.min(dtRaw, P.MAX_DT);
        if (this.rising) this.riseElapsed += dt;

        // The falling mino's sides are walls for this frame, at the position it had when the frame began.
        const falling = this.sideWall && this.flow.kind === 'drop' ? this.flow.piece : null;
        this.player = stepPlayer(this.grid, this.player, input, dt, falling);
        const reachedBeforeFlow = reachedGoal(this.player);

        this.advanceFlow(dt);

        if (this.status === 'playing' && reachedBeforeFlow) {
            this.status = 'cleared';
        }
        if (this.status === 'playing' && this.crumbleEnabled) this.crumble.step(this.grid, this.player, dt);
        this.maxHeight = Math.max(this.maxHeight, this.height);
        // Nothing is shown for the frame that ends the round, so its events are not left for later readers.
        if (this.status !== 'playing') this.events.length = 0;
    }

    private advanceFlow(dt: number): void {
        const flow = this.flow;
        if (flow.kind === 'wait') {
            flow.timer -= dt;
            if (flow.timer <= 0) {
                this.flow = {
                    kind: 'telegraph',
                    plan: planRandom(this.grid, this.nextRandom, this.wellCol, { mistakeRate: this.aiMistakeRate }),
                    t: 0,
                };
            }
        } else if (flow.kind === 'telegraph') {
            flow.t += dt;
            if (flow.t >= this.telegraphTime) {
                const { kind, rot, col } = flow.plan;
                const piece: Piece = { kind, rot, cells: shapeCells(kind, rot), col, y: 0 };
                this.hold = 0;
                this.hesitated = false;
                this.flow = { kind: 'drop', piece, plan: flow.plan };
                this.next = this.previewNext(flow.plan);
            }
        } else {
            this.advanceDrop(flow.piece, flow.plan, dt);
        }
    }

    /** The next number of the random stream: one drawn for a preview first, then a fresh one. */
    private readonly nextRandom = (): number => this.drawn.shift() ?? this.rng();

    /**
     * What the AI will pick for the mino after `plan`: it plans on a copy of the field as it will be once `plan` is
     * fixed and its full rows are gone. The numbers it draws are kept in `drawn` and handed to the real plan later,
     * so the stream and the AI's results are the same as without a preview.
     */
    private previewNext(plan: Plan): Plan | null {
        // A rise between the lock and the next plan changes the board, so the frame would show a wrong place.
        if (this.rising || plan.row < P.TOP_OUT_ROW) return null;
        const board = this.grid.map((row) => row.slice());
        lockPiece(board, { kind: plan.kind, rot: plan.rot, cells: shapeCells(plan.kind, plan.rot), col: plan.col, y: 0 }, plan.row);
        clearLines(board);
        let i = 0;
        const peek = (): number => {
            if (i === this.drawn.length) this.drawn.push(this.rng());
            return this.drawn[i++];
        };
        return planRandom(board, peek, this.wellCol, { mistakeRate: this.aiMistakeRate });
    }

    /**
     * One frame of the fall. The hesitating drop (docs/spec.md "one mino's flow" 2): a placement picked by `hesitates`
     * stops once at HESITATE_AT of its fall for HESITATE_TIME on the round's clock; the frame's leftover time pays for
     * the stop, and whatever is left after the stop falls on. During the stop the mino sways sideways and comes back to
     * its landing column. A player under the stopped mino is crushed as usual.
     */
    private advanceDrop(piece: Piece, plan: Plan, dt: number): void {
        let current = piece;
        let left = dt;
        if (this.hesitateEnabled && !this.hesitated && hesitates(plan)) {
            const toStop = Math.max(0, (P.HESITATE_AT * plan.row - current.y) / P.DROP_SPEED);
            if (toStop <= left) {
                const moved = this.fall(current, plan, toStop);
                if (moved === null) return;
                current = moved;
                left -= toStop;
                this.hesitated = true;
                this.hold = P.HESITATE_TIME;
                this.sway = this.drawSway();
            }
        }
        if (this.hold > 0) {
            current = { ...current, col: this.swayCol(current, plan) };
            const crushes = this.sideWall ? pieceCrushesBody : pieceCrushesPlayer;
            if (crushes(current, this.player)) {
                this.lose('crushed');
                return;
            }
            const used = Math.min(this.hold, left);
            this.hold -= used;
            left -= used;
            if (left <= 0) {
                this.flow = { kind: 'drop', piece: current, plan };
                return;
            }
            current = { ...current, col: plan.col };
        }
        this.fall(current, plan, left);
    }

    /**
     * The sway of one pause: a random step of -1, 0 or +1 for each quarter but the last, which is 0 (back on the
     * landing column). Drawn once when the pause starts, from `swayRng`; the stop itself stays free of randomness.
     */
    private drawSway(): number[] {
        const steps = Array.from({ length: SWAY_QUARTERS - 1 }, () => Math.floor(this.swayRng() * 3) - 1);
        return [...steps, 0];
    }

    /**
     * The column the paused mino is shown at: it takes its quarter's sway step (HESITATE_SWAY columns per unit), and
     * stays on its landing column for a quarter whose step is blocked by the field, or whose target column would put a
     * cell on the player's body (decided every frame, docs/spec/falling-side-wall.md "hesitation sway").
     */
    private swayCol(piece: Piece, plan: Plan): number {
        const elapsed = P.HESITATE_TIME - this.hold;
        const quarter = Math.min(SWAY_QUARTERS - 1, Math.floor(elapsed / (P.HESITATE_TIME / SWAY_QUARTERS)));
        const target = plan.col + this.sway[quarter] * P.HESITATE_SWAY;
        const top = Math.floor(piece.y);
        const free = canPlace(this.grid, piece.cells, target, top) && canPlace(this.grid, piece.cells, target, top + 1);
        const onBody = this.sideWall && pieceCrushesPlayer({ ...piece, col: target }, this.player);
        return free && !onBody ? target : plan.col;
    }

    /** Drops the piece for `time` seconds; returns the piece while it still falls, or null when it crushed or locked. */
    private fall(piece: Piece, plan: Plan, time: number): Piece | null {
        const res = stepPiece(this.grid, piece, time, this.player, this.sideWall);
        if (res.crushed) {
            this.lose('crushed');
            return null;
        }
        if (res.lockedRow === null) {
            this.flow = { kind: 'drop', piece: res.piece, plan };
            return res.piece;
        }
        this.lock(res.piece, res.lockedRow);
        return null;
    }

    private lock(piece: Piece, lockedRow: number): void {
        lockPiece(this.grid, piece, lockedRow);
        this.flow = { kind: 'wait', timer: P.SPAWN_DELAY };
        this.next = null;
        if (lockedRow < P.TOP_OUT_ROW) {
            this.lose('toppedOut');
            return;
        }
        const absolute = piece.cells.map(({ c, r }) => ({ c: piece.col + c, r: lockedRow + r }));
        const cleared = clearLines(this.grid);
        let lockedCells = cellsAfterClear(absolute, cleared);
        let clearedRows = cleared;
        if (cleared.length > 0) {
            this.score += clearScore(cleared.length);
            this.crumble.followClears(cleared);
            this.player = shiftForClears(this.grid, this.player, cleared);
        }
        const hole = this.rising && riseDue(this.riseElapsed) ? this.rise() : null;
        if (hole !== null) {
            // The flashes are drawn on the risen field, one row up.
            lockedCells = cellsAfterRise(lockedCells);
            clearedRows = clearedRows.map((r) => r - 1);
        }
        this.events.push({ kind: 'locked', cells: lockedCells });
        if (clearedRows.length > 0) this.events.push({ kind: 'cleared', rows: clearedRows });
        if (hole !== null) this.events.push({ kind: 'risen', hole });
    }

    /**
     * One rise (docs/spec/rising.md "rise steps"), right after a lock and its line clear. Returns the hole
     * column, or null when the field was stacked too high by it (the round is lost then and nothing else happens).
     */
    private rise(): number | null {
        const hole = holeColumn(this.riseRng());
        if (riseGrid(this.grid, hole)) {
            this.lose('toppedOut');
            return null;
        }
        this.player = pushUpForRise(this.grid, this.player);
        this.crumble.followRise();
        this.riseElapsed = 0;
        return hole;
    }

    private lose(reason: LoseReason): void {
        this.status = 'lost';
        this.loseReason = reason;
    }
}
