import { Scene, type GameObjects } from 'phaser';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { P, WIDTH, HEIGHT } from '../params';
import { InputArbiter, type StickView } from '../logic/input';
import {
    createPause, PAUSE_HINT, PAUSE_HINT_COLOR, PAUSE_TITLE, PAUSE_TITLE_COLOR,
} from '../logic/pause';
import type { MoveInput } from '../logic/player';
import { Round } from '../logic/round';
import { risingEnabled } from '../logic/rising';
import { DEV_MAX_STAGE, FIRST_STAGE } from '../logic/stage';
import { recordRun } from '../logic/best';
import { difficultyValues, type Difficulty } from '../logic/difficulty';
import { saveReachedStage } from '../logic/progress';
import { BoardView, type BoardViewOptions } from './BoardView';
import { bestStoreFor } from './bestStore';
import { difficultyStore } from './difficultyStore';
import { progressStoreFor } from './progressStore';
import type { ResultData } from './Result';
import { SceneInput } from './SceneInput';
import { resolveStage } from 'dev-stage';

type Phase = 'playing' | 'ended';

/** Extra time to keep redrawing after the shake, so its last frame is shown. */
const RENDER_MARGIN_MS = 100;

/** One frame's worth of control: the moves and, for the touch stick, what to draw. */
export interface Control {
    move: MoveInput;
    stick: StickView | null;
}

/**
 * Plays one attempt, from the first frame, until it is cleared or lost. The Title starts it, and so does
 * a retry from the Result. `Demo` is a subclass that lets a bot play behind the Title; the hooks below are
 * the only places it differs (the normal path is the default of each).
 */
export class Game extends Scene {
    protected phase: Phase = 'playing';
    /** True for the demo behind the Title: its dev-only state goes to its own global, not the game's. */
    protected readonly isDemo: boolean = false;
    protected round!: Round;
    protected view!: BoardView;
    private controls: SceneInput | null = null;
    private arbiter: InputArbiter | null = null;
    /** Frame clock (ms) while playing; advances by the capped frame time and stops while paused or once the round ends. */
    private clock = 0;
    /** Seconds of play so far (dt capped at MAX_DT like the round's). */
    protected playSec = 0;
    /** Milliseconds since the round ended. */
    private sinceEnd = 0;
    /** Auto-pause: the page going hidden or the window losing focus stops the round (docs/spec/pause.md). */
    private pause = createPause();
    /** The veil and texts shown over the board while auto-paused. */
    private pauseLayer!: GameObjects.Container;

    /** The stage being played (docs/spec/stages.md): shown, and from stage 2 on rows rise (docs/spec/rising.md). */
    protected stage = FIRST_STAGE;
    /** The difficulty of this run (docs/spec.md "difficulty"): read when the Game starts, normal for the demo. */
    protected difficulty: Difficulty = 'normal';

    constructor(key = 'Game') {
        super(key);
    }

    /** The Title and the Result start a Game with `{ stage }`; the demo gets no data. */
    init(data?: { stage?: number }): void {
        this.stage = data?.stage ?? FIRST_STAGE;
    }

    create(): void {
        // The Scene instance is reused on retry, so every per-run field is reset here.
        this.phase = 'playing';
        this.clock = 0;
        this.playSec = 0;
        this.sinceEnd = 0;
        this.pause = createPause();
        // The difficulty the Title last selected (docs/spec.md "difficulty"); the demo always plays normal.
        this.difficulty = this.isDemo ? 'normal' : difficultyStore.load();
        // Rows rise from stage 2 on, never in the demo behind the Title (docs/spec/rising.md).
        this.round = new Round(Math.random, {
            swayRng: Math.random, rising: !this.isDemo && risingEnabled(this.stage), riseRng: Math.random,
            ...difficultyValues(this.difficulty),
        });
        this.view = new BoardView(this, this.viewOptions());
        this.pauseLayer = this.createPauseLayer();
        this.setupControls();
        this.view.draw(this.round, null, 0, 0, false);
    }

    update(_time: number, deltaMs: number): void {
        if (this.phase === 'ended') {
            // The round is over: only the shake needs frames; afterwards the picture is static.
            this.sinceEnd += deltaMs;
            if (this.sinceEnd <= P.RESULT_SHAKE_TIME * 1000 + RENDER_MARGIN_MS) {
                this.view.draw(this.round, null, this.clock, 0, false);
            }
            return;
        }

        const wasPaused = this.pause.isPaused;
        const dt = this.pause.frame(deltaMs);
        const paused = this.pause.isPaused;
        if (paused || wasPaused) {
            this.syncPauseLayer(paused);
            // While paused, and on the frame it resumes, the keys and fingers held right now are ignored
            // until released: the tap or key that resumes never acts on the game (docs/spec/pause.md).
            this.ignoreHeldInput();
        }
        if (paused) {
            this.publishQa(); // the QA state keeps saying paused while the last frame stays under the veil
            return;
        }

        const control = this.readControl(dt);
        // Advance from the frozen value so a paused stretch is never counted in the clock (docs/spec/pause.md).
        this.clock += dt * 1000;
        this.playSec += dt;
        this.round.step(dt, control.move);
        if (this.round.status !== 'playing') this.finish();
        // After the round ends the scene keeps running (so the shake plays) but nothing advances.
        const playing = this.phase === 'playing';
        this.view.draw(this.round, playing ? control.stick : null, this.clock, deltaMs, playing);
        this.publishQa();
    }

    /** The veil and its two texts, shown over the whole board while auto-paused (docs/spec/pause.md). */
    private createPauseLayer(): GameObjects.Container {
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: WIDTH / 2, y: HEIGHT / 2 + offsetY, text: content,
            style: { fontFamily: 'sans-serif', fontSize: `${fontSize}px`, color },
        });
        return createPauseOverlay(this, {
            width: WIDTH,
            height: HEIGHT,
            dimAlpha: P.PAUSE_DIM_ALPHA,
            depth: P.PAUSE_LAYER_DEPTH,
            title: text(P.PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE, P.PAUSE_TITLE_SIZE, PAUSE_TITLE_COLOR),
            hint: text(P.PAUSE_HINT_OFFSET_Y, PAUSE_HINT, P.PAUSE_HINT_SIZE, PAUSE_HINT_COLOR),
        });
    }

    /** Shows the veil while paused; when the pause begins, cuts the shake and drops the stick from the frozen frame. */
    private syncPauseLayer(visible: boolean): void {
        this.pauseLayer.setVisible(visible);
        if (!this.pause.pausedThisFrame) return;
        // The veil must not sit on a shifted view.
        this.cameras.main.shakeEffect.reset();
        // The fingers in flight let go: draw the frozen frame again without the stick.
        this.view.draw(this.round, null, this.clock, 0, true);
    }

    /** Keys and fingers held right now are ignored until released, and the input in flight is dropped. */
    private ignoreHeldInput(): void {
        if (this.controls && this.arbiter) this.arbiter.blockHeld(this.controls.read());
    }

    /** QA only (dev build): a read-only view of the run for browser scenarios; never in the production bundle. */
    private publishQa(): void {
        if (!import.meta.env.DEV || (this.phase as Phase) === 'ended') return;
        // Lets browser scenarios wait for a state, and gives them the Round to stage rare situations such
        // as reaching the goal. The demo behind the Title writes its own global so it never hides the
        // Title's or the game's.
        (window as unknown as Record<string, unknown>)[this.isDemo ? '__qaDemo' : '__qa'] = {
            scene: this.sys.settings.key,
            stage: this.isDemo ? null : this.stage,
            phase: this.phase,
            status: this.round.status,
            flow: this.round.flow.kind,
            height: this.round.height,
            player: { x: this.round.player.x, y: this.round.player.y },
            round: this.round,
            paused: this.pause.isPaused,
            ...(this.isDemo ? {} : {
                difficulty: this.difficulty,
                gotoStage: (n: unknown) => {
                    const stage = resolveStage(n, DEV_MAX_STAGE);
                    if (stage !== null) this.scene.restart({ stage });
                },
            }),
        };
    }

    /** What the Scene shows: the guide is for the player's first stage only, never for the demo. */
    protected viewOptions(): BoardViewOptions {
        return { hints: this.stage === FIRST_STAGE, stage: this.stage };
    }

    /** Listens to the player. Keys and fingers held right now stay ignored until released. */
    protected setupControls(): void {
        this.controls = new SceneInput(this, this.pause);
        this.arbiter = new InputArbiter({
            deadzone: P.STICK_DEADZONE,
            ringRadius: P.STICK_RING_RADIUS,
            jumpFlick: P.STICK_JUMP_FLICK,
            jumpRelease: P.STICK_JUMP_RELEASE,
            tapMaxTime: P.TAP_MAX_TIME,
            tapSlop: P.TAP_SLOP,
            tapJumpHold: P.TAP_JUMP_HOLD,
        });
        this.arbiter.blockHeld(this.controls.read());
        // Auto-pause on the game's hidden / blur events (docs/spec/pause.md); the demo has none of this.
        bindPauseTriggers(this, this.pause);
    }

    /** This frame's moves: the keyboard and the touch pad. `dt` is the frame time in seconds, capped. */
    protected readControl(dt: number): Control {
        // The arbiter returns one reused object (same shape as Control): nothing is allocated per frame.
        return this.arbiter!.read(this.controls!.read(), dt);
    }

    /** The round is over: show the result (the demo has none). */
    protected onRoundEnd(): void {
        // Both a game over and a clear record the best (docs/spec.md "best record"); the demo never does.
        if (!this.isDemo) {
            recordRun(bestStoreFor(this.difficulty), this.stage, this.round.maxHeight);
            // A clear saves the next stage to resume from under this difficulty's progress; a loss never writes.
            if (this.round.status === 'cleared') saveReachedStage(progressStoreFor(this.difficulty), this.stage);
        }
        const data: ResultData = {
            status: this.round.status === 'cleared' ? 'cleared' : 'lost',
            reason: this.round.loseReason,
            maxHeight: this.round.maxHeight,
            stage: this.stage,
        };
        this.scene.launch('Result', data);
        if (data.status === 'lost') {
            this.cameras.main.shake(P.RESULT_SHAKE_TIME * 1000, P.RESULT_SHAKE_INTENSITY);
        }
    }

    private finish(): void {
        this.phase = 'ended';
        this.onRoundEnd();
    }
}
