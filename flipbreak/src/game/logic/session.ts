// The Game Scene's rules as one pure object: phases, plunger, lives, score, stall rescue (docs/spec.md "Game").
import {
    CHARGE_TIME,
    BUMPER_SCORE,
    SLING_SCORE,
    CLEAR_PAUSE,
    FRAME_DT_MAX,
    LIVES,
    PHYSICS_DT,
    RESULT_DELAY,
    STAGE_COUNT,
    STALL_SPEED,
    STALL_TIME,
    STOPPER_TIME,
} from '../params';
import {
    ballAt,
    ballCount,
    ballSpeed,
    isReady,
    launchSpeed,
    makeBall,
    makeFlippers,
    removeBall,
    stepWorld,
    type Ball,
    type StepSink,
    type World,
} from './physics';
import { loadBlocks, loadBumpers, loadSlings, stageCleared } from './stages';

export type Phase = 'playing' | 'stageClear' | 'ending';

export interface FrameInput {
    left: boolean;
    right: boolean;
    /** The plunger is being charged this frame (already requires the ball to be ready). */
    charge: boolean;
}

/** What the Result Scene needs. */
export interface ResultData {
    score: number;
    /** The stage the play reached (the one it ended on; STAGE_COUNT after an all-clear). */
    stage: number;
    cleared: boolean;
}

/**
 * What happened in one `frame()` call. The same object (and arrays) is reused by every call, emptied at the
 * start of each: read it right away and don't keep it for the next frame.
 */
export interface FrameEvents {
    /** The ball was launched from the lane this frame. */
    launched: boolean;
    /** Set when the Scene should move on to Result. */
    result: ResultData | null;
    /** Indices (in `world.blocks`) of the blocks broken this frame, in the order they broke. */
    brokenBlocks: number[];
    /** Points each of those blocks gave, in the same order (SCORE_BLOCK times the chain multiplier). */
    blockPoints: number[];
    /** The chain multiplier each of those blocks scored with, in the same order (1..CHAIN_MAX). */
    blockChain: number[];
    /** Indices (in `world.bumpers`) of the bumpers hit this frame, each once, in ascending order. */
    hitBumpers: number[];
    /** Sides (0 left, 1 right) of the slings that kicked this frame, each once, in ascending order. */
    hitSlings: number[];
    /** Balls lost this frame (0 or 1). */
    ballsLost: number;
    /** A stage's blocks were all broken this frame (the scene saves progress on it). */
    stageCleared: boolean;
}

export class GameSession {
    stage = 1;
    lives = LIVES;
    score = 0;
    phase: Phase = 'playing';
    /** Plunger charge, 0..1. */
    charge = 0;
    /** Seconds left on the stopper (0 while it is away). */
    stopperTimer = 0;
    /** Bumped whenever the blocks drawn change (a block broke, a hard block took a hit, a stage started). */
    blocksVersion = 0;
    world!: World;

    private charging = false;
    private phaseTimer = 0;
    private acc = 0;
    /** A stopper block broke in this step: put the pin out at the step's end. */
    private pendingStopper = false;
    /** Seconds each ball has sat still (docs/spec/multiball.md "詰まりの救済"); a ball not in the map counts 0. */
    private readonly stalls = new Map<Ball, number>();
    private readonly events: FrameEvents = {
        launched: false,
        result: null,
        brokenBlocks: [],
        blockPoints: [],
        blockChain: [],
        hitBumpers: [],
        hitSlings: [],
        ballsLost: 0,
        stageCleared: false,
    };
    private readonly sink: StepSink = {
        block: (i, points, multiplier) => {
            this.events.brokenBlocks.push(i);
            this.events.blockPoints.push(points);
            this.events.blockChain.push(multiplier);
            if (this.world.blocks[i].stopper) this.pendingStopper = true;
        },
        bumper: (i) => {
            if (!this.events.hitBumpers.includes(i)) this.events.hitBumpers.push(i);
        },
        sling: (i) => {
            if (!this.events.hitSlings.includes(i)) this.events.hitSlings.push(i);
        },
    };

    constructor(firstStage = 1) {
        this.startStage(firstStage);
    }

    /** The only ball on the table sits in the lane, ready to be launched. */
    get ready(): boolean {
        return this.world.extras.length === 0 && isReady(this.world.ball);
    }

    /** The centre message ("STAGE n CLEAR" / "ALL CLEAR"), or null when there is none. */
    get message(): string | null {
        if (this.phase !== 'stageClear') return null;
        return this.stage === STAGE_COUNT ? 'ALL CLEAR' : `STAGE ${this.stage} CLEAR`;
    }

    /** Drop any charge (the screen is covered, for instance). */
    cancelCharge(): void {
        this.charge = 0;
        this.charging = false;
    }

    frame(input: FrameInput, deltaMs: number): FrameEvents {
        const ev = this.events;
        ev.launched = false;
        ev.result = null;
        ev.brokenBlocks.length = 0;
        ev.blockPoints.length = 0;
        ev.blockChain.length = 0;
        ev.hitBumpers.length = 0;
        ev.hitSlings.length = 0;
        ev.ballsLost = 0;
        ev.stageCleared = false;
        const dt = Math.min(deltaMs / 1000, FRAME_DT_MAX);
        if (this.phase !== 'playing') {
            this.waitPhase(dt, ev);
            return ev;
        }
        ev.launched = this.updatePlunger(input.charge, dt);
        this.runPhysics(input, dt);
        if (ev.hitBumpers.length > 1) ev.hitBumpers.sort((a, b) => a - b);
        if (ev.hitSlings.length > 1) ev.hitSlings.sort((a, b) => a - b);
        if (this.phase === 'playing') this.updateStall(input, dt);
        return ev;
    }

    private waitPhase(dt: number, ev: FrameEvents): void {
        this.phaseTimer -= dt;
        if (this.phaseTimer > 0) return;
        if (this.phase === 'ending') {
            ev.result = { score: this.score, stage: this.stage, cleared: false };
        } else if (this.stage === STAGE_COUNT) {
            ev.result = { score: this.score, stage: this.stage, cleared: true };
        } else {
            this.startStage(this.stage + 1);
        }
    }

    /** Charge while held; launch when everything is released. Returns whether the ball was launched. */
    private updatePlunger(held: boolean, dt: number): boolean {
        if (held) {
            this.charge = Math.min(1, this.charge + dt / CHARGE_TIME);
            this.charging = true;
            return false;
        }
        const launch = this.charging && this.ready;
        if (launch) {
            this.world.ball.vx = 0;
            this.world.ball.vy = -launchSpeed(this.charge);
            this.world.ball.chain = 0;
            this.world.ball.bumperHits = 0;
        }
        this.cancelCharge();
        return launch;
    }

    private runPhysics(input: FrameInput, dt: number): void {
        this.acc += dt;
        while (this.acc >= PHYSICS_DT) {
            this.acc -= PHYSICS_DT;
            this.tickStopper();
            const ev = stepWorld(this.world, input.left, input.right, PHYSICS_DT, this.sink);
            this.score += ev.blockPoints + ev.bumpers * BUMPER_SCORE + ev.slings * SLING_SCORE;
            if (ev.blocks > 0 || ev.blockHits > 0) this.blocksVersion += 1;
            if (ev.drained) {
                this.pendingStopper = false;
                this.loseBall();
                return;
            }
            if (stageCleared(this.world.blocks)) {
                this.pendingStopper = false;
                this.events.stageCleared = true;
                this.enterPhase('stageClear', CLEAR_PAUSE);
                return;
            }
            if (this.pendingStopper) {
                this.pendingStopper = false;
                this.putOutStopper();
            }
        }
    }

    private loseBall(): void {
        this.lives -= 1;
        this.events.ballsLost += 1;
        this.acc = 0;
        this.stalls.clear();
        this.cancelCharge();
        this.removeStopper();
        if (this.lives <= 0) {
            this.enterPhase('ending', RESULT_DELAY);
            return;
        }
        this.world.ball = makeBall();
        this.world.extras = [];
    }

    private enterPhase(phase: Phase, seconds: number): void {
        this.phase = phase;
        this.phaseTimer = seconds;
        this.acc = 0;
        this.cancelCharge();
    }

    /** Put the stopper pin out (or restart its time: it never goes past STOPPER_TIME). */
    private putOutStopper(): void {
        this.stopperTimer = STOPPER_TIME;
        this.world.stopper = true;
    }

    private removeStopper(): void {
        this.stopperTimer = 0;
        this.world.stopper = false;
    }

    /** Count the stopper down one physics step; it goes away as soon as its time is up. */
    private tickStopper(): void {
        if (!this.world.stopper) return;
        this.stopperTimer -= PHYSICS_DT;
        if (this.stopperTimer <= 1e-9) this.removeStopper();
    }

    /**
     * Rescue the balls that sat still on the table, each counted on its own: with other balls in play the still ball
     * is taken away; the only ball goes back to the lane. Nothing is lost either way.
     */
    private updateStall(input: FrameInput, dt: number): void {
        const pressed = input.left || input.right;
        for (let i = 0; i < ballCount(this.world); ) {
            const ball = ballAt(this.world, i);
            const still = !isReady(ball) && !pressed && ballSpeed(ball) < STALL_SPEED;
            const t = still ? (this.stalls.get(ball) ?? 0) + dt : 0;
            if (t < STALL_TIME) {
                this.stalls.set(ball, t);
                i += 1;
                continue;
            }
            this.stalls.delete(ball);
            if (ballCount(this.world) > 1) {
                removeBall(this.world, i);
                continue;
            }
            this.world.ball = makeBall();
            this.cancelCharge();
            i += 1;
        }
    }

    private startStage(stage: number): void {
        this.stage = stage;
        this.phase = 'playing';
        this.phaseTimer = 0;
        this.acc = 0;
        this.stalls.clear();
        this.cancelCharge();
        this.stopperTimer = 0;
        this.pendingStopper = false;
        this.blocksVersion += 1;
        this.world = {
            ball: makeBall(),
            extras: [],
            flippers: makeFlippers(),
            bumpers: loadBumpers(stage),
            slings: loadSlings(stage),
            blocks: loadBlocks(stage),
        };
    }
}
