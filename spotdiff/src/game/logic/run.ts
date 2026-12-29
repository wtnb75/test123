import { PARAMS } from '../params';
import type { Stage } from './generate';
import { hintTarget } from './hint';
import { judgeClick } from './judge';
import { Side, diffsAt } from './motion';

export type Phase = 'play' | 'clear' | 'won' | 'over' | 'paused';
/** 'still': the usual pictures; 'motion': every shape swings (docs/spec/motion-mode.md). */
export type GameMode = 'still' | 'motion';
export type ClickOutcome = 'ignored' | 'hit' | 'miss';
/** What `tick` asks the Scene to do: draw the next stage, or leave for the Result Scene. */
export type TickEvent = 'none' | 'stage' | 'result';

export interface RunOptions {
    date: number;
    setNo: number;
    makeStage: (stage: number) => Stage;
    mode?: GameMode;
    /** The stage the set starts on (dev stage selection); 1 when missing. */
    firstStage?: number;
    /** The page is already hidden when the run starts: begin in `paused`. */
    startHidden?: boolean;
}

export interface RunSummary {
    date: number;
    setNo: number;
    mode: GameMode;
    won: boolean;
    stage: number;
    score: number;
}

type ActivePhase = Exclude<Phase, 'paused'>;

/**
 * Progress of one set (5 stages): stage timer, discovery, score, and the auto-pause state machine.
 * All time comes in through `tick(dtMs)`, so it is deterministic and Phaser-free.
 */
export class Run {
    readonly date: number;
    readonly setNo: number;
    readonly mode: GameMode;
    stageNo = 1;
    stage: Stage;
    found = new Set<number>();
    timeLeft: number;
    score = 0;
    phase: Phase = 'play';
    /** Index of the difference found by the latest hit, or -1 (used to start its pop-in effect). */
    lastHit = -1;
    /** Whether this stage's HINT has been used (once per stage). */
    hintUsed = false;
    /** Milliseconds the HINT circle still shows (counted only while playing). */
    hintMs = 0;
    /** Milliseconds since the stage began (motion mode's clock); frozen while paused, back to 0 at each stage. */
    motionMs = 0;
    private hintIndex = -1;

    private readonly makeStage: (stage: number) => Stage;
    private resumeTo: ActivePhase = 'play';
    private waitMs = 0;
    private visible = true;
    private lockMs = 0;
    private finished = false;

    constructor(opts: RunOptions) {
        this.date = opts.date;
        this.setNo = opts.setNo;
        this.mode = opts.mode ?? 'still';
        this.makeStage = opts.makeStage;
        this.stageNo = opts.firstStage ?? 1;
        this.stage = this.makeStage(this.stageNo);
        this.timeLeft = PARAMS.timeLimits[this.stageNo - 1];
        if (opts.startHidden) this.hide();
    }

    /** Whole seconds shown in the HUD. */
    get displaySeconds(): number {
        return Math.ceil(this.timeLeft);
    }

    /** The difference the HINT circle marks while it shows, or null. */
    get hintShown(): number | null {
        return this.hintMs > 0 ? this.hintIndex : null;
    }

    get won(): boolean {
        return this.phase === 'paused' ? this.resumeTo === 'won' : this.phase === 'won';
    }

    summary(): RunSummary {
        return { date: this.date, setNo: this.setNo, mode: this.mode, won: this.won, stage: this.stageNo, score: this.score };
    }

    /** A tap at panel-local coordinates of the picture `panel` (in motion mode the hit circles are where that picture's shapes are now). */
    click(x: number, y: number, panel: Side = 0): ClickOutcome {
        if (this.phase !== 'play') return 'ignored';
        const diffs = this.stage.motion ? diffsAt(this.stage, panel, this.motionMs) : this.stage.diffs;
        const hit = judgeClick(diffs, this.found, x, y);
        if (hit < 0) {
            this.timeLeft = Math.max(0, this.timeLeft - PARAMS.missPenalty);
            if (this.timeLeft <= 0) this.timeUp();
            return 'miss';
        }
        this.found.add(hit);
        this.lastHit = hit;
        if (hit === this.hintIndex) this.hintMs = 0;
        if (this.found.size >= this.stage.diffs.length) this.stageCleared();
        return 'hit';
    }

    /** Advances time by `dtMs`; `paused` never consumes any. */
    tick(dtMs: number): TickEvent {
        if (this.finished) return 'none';
        if (this.phase === 'paused') {
            if (this.visible) this.lockMs = Math.max(0, this.lockMs - dtMs);
            return 'none';
        }
        this.motionMs += dtMs;
        if (this.phase === 'play') {
            this.timeLeft -= dtMs / 1000;
            this.hintMs = Math.max(0, this.hintMs - dtMs);
            if (this.timeLeft <= 0) this.timeUp();
            return 'none';
        }
        this.waitMs -= dtMs;
        if (this.waitMs > 0) return 'none';
        if (this.phase === 'clear') {
            this.nextStage();
            return 'stage';
        }
        this.finished = true;
        return 'result';
    }

    /** The page became hidden. Returns true when this entered `paused` (the Scene stops its effects). */
    hide(): boolean {
        this.visible = false;
        if (this.phase === 'paused') return false;
        this.resumeTo = this.phase;
        this.phase = 'paused';
        return true;
    }

    /**
     * The window lost focus. The page may stay visible (no `show` then follows), so the resume lock starts now.
     * Returns true when this entered `paused`.
     */
    blur(): boolean {
        if (this.phase === 'paused') return false;
        this.resumeTo = this.phase;
        this.phase = 'paused';
        this.lockMs = PARAMS.resumeInputLockMs;
        return true;
    }

    /** The page became visible again; the resume tap is ignored for `resumeInputLockMs`. */
    show(): void {
        this.visible = true;
        this.lockMs = PARAMS.resumeInputLockMs;
    }

    /** A tap while paused. Returns true when it resumed the run (the tap is then consumed). */
    resume(): boolean {
        if (this.phase !== 'paused' || !this.visible || this.lockMs > 0) return false;
        this.phase = this.resumeTo;
        return true;
    }

    /**
     * The HINT button: once per stage, only while playing and while a difference is left. It costs
     * `hintPenaltySec` seconds (never below 0; reaching 0 ends the stage as time-up). Returns the marked difference, or null.
     */
    useHint(): number | null {
        if (this.phase !== 'play' || this.hintUsed) return null;
        const target = hintTarget(this.stage.diffs, this.found);
        if (target === null) return null;
        this.hintUsed = true;
        this.hintIndex = target;
        this.hintMs = PARAMS.hintShowMs;
        this.timeLeft = Math.max(0, this.timeLeft - PARAMS.hintPenaltySec);
        if (this.timeLeft <= 0) this.timeUp();
        return target;
    }

    private stageCleared(): void {
        this.score += Math.ceil(this.timeLeft);
        this.phase = this.stageNo >= PARAMS.stageCount ? 'won' : 'clear';
        this.waitMs = PARAMS.stageClearPauseMs;
    }

    private timeUp(): void {
        this.timeLeft = 0;
        this.hintMs = 0;
        this.phase = 'over';
        this.waitMs = PARAMS.resultRevealMs;
    }

    private nextStage(): void {
        this.stageNo += 1;
        this.stage = this.makeStage(this.stageNo);
        this.found = new Set();
        this.lastHit = -1;
        this.hintUsed = false;
        this.hintMs = 0;
        this.hintIndex = -1;
        this.motionMs = 0;
        this.timeLeft = PARAMS.timeLimits[this.stageNo - 1];
        this.phase = 'play';
    }
}
