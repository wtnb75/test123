import { Core, type GameObjects, type Input, Scene, type Types } from 'phaser';
import { resolveStage } from 'dev-stage';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import {
    ENDLESS_MODE,
    FONT_HINT,
    FONT_HUD,
    FONT_LIVES,
    FONT_PAUSE_HINT,
    FONT_PAUSE_TITLE,
    type GameMode,
    GOAL_VIEW_MARGIN,
    HINT_OFFSET_1,
    HINT_OFFSET_2,
    HIT_SHAKE_INTENSITY,
    HIT_SHAKE_MS,
    HOMING_TURN_SEC,
    HUD_X,
    HUD_Y,
    LIVES,
    LIVES_X_MARGIN,
    LIVES_Y,
    PAUSE_DIM_ALPHA,
    PLAYER_H,
    PUFF_MAX,
    PX_PER_METER,
    RESULT_DELAY,
    SCREEN_WIDTH,
    SHAKE_INTENSITY,
    SHAKE_MS,
    STAGES,
} from '../params';
import { displayMeters } from '../logic/difficulty';
import { moveEvents, shouldHitShake } from '../logic/effects';
import { HINT_LINES, hudText, livesDisplay } from '../logic/layout';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { createPause, pauseKeyDown, acceptPointerDown } from '../logic/pause';
import { createSim, simMeters, stepSim, type Sim } from '../logic/sim';
import { stageForMode } from '../logic/stages';
import { combineDir, TouchTracker } from '../logic/touch';
import {
    addLabel,
    applyScreenSize,
    BG_CSS,
    COLOR,
    DEPTH,
    RotateGuard,
    UI_FONT,
} from './ui';
import { type ConfettiStart, type Puff, WorldView } from './worldView';

export class Game extends Scene {
    protected sim!: Sim;
    private touch = new TouchTracker();
    private pause = createPause();
    /** Veil and texts over the world and HUD while auto-paused. */
    private pauseLayer!: GameObjects.Container;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private cursors!: Types.Input.Keyboard.CursorKeys;
    private view!: WorldView;
    private hud!: GameObjects.Text;
    /** The hearts still kept and the hearts lost, side by side at the top right. */
    private heartsKept!: GameObjects.Text;
    private heartsLost!: GameObjects.Text;
    /** Lives shown now (the hearts are redrawn only when it changes). */
    private shownLives = -1;
    /** Button presses since the last frame; applied at the start of the next update. */
    private pending = 0;
    /** Seconds spent in `ending` (the frozen screen before Result). */
    private endingFor = 0;
    /** The effect clock: the sum of the frame times while the scene runs (frozen by the rotate notice). */
    protected fx = 0;
    protected puffs: Puff[] = [];
    /** Where the confetti starts (set when the run ends with a clear). */
    private confettiAt: ConfettiStart | null = null;

    /** `key` lets the Title's demo Scene (a subclass) register under its own name. */
    constructor(key = 'Game') {
        super(key);
    }

    create(data: { stage?: number; mode?: GameMode } = {}) {
        // The logical size is decided here and stays for Game and Result.
        const { height } = applyScreenSize(this);
        const mode: GameMode = data.mode === ENDLESS_MODE ? ENDLESS_MODE : 'stage';
        this.sim = createSim(height, stageForMode(mode, data.stage), mode);
        this.touch = new TouchTracker();
        this.pause = createPause();
        this.pending = 0;
        this.endingFor = 0;
        this.fx = 0;
        this.puffs = [];
        this.confettiAt = null;
        this.cameras.main.resetFX(); // no shake left over from the run before
        this.cameras.main.setBackgroundColor(BG_CSS);
        this.cameras.main.scrollY = this.sim.viewTop;

        const cx = this.scale.gameSize.width / 2;
        this.addHints(cx);
        this.view = new WorldView(this);
        this.createHud();
        this.setupControls();
        if (import.meta.env.DEV) {
            const isDemo = this.sys.settings.key === 'Demo';
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => (isDemo ? 'Demo' : 'Game'), enumerable: true },
                size: {
                    get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }),
                    enumerable: true,
                },
                guard: { get: () => this.guard?.active ?? false, enumerable: true },
                walls: { get: () => this.sim.walls.map((w) => ({ ...w })), enumerable: true },
                spikes: { get: () => this.sim.spikes.map((sp) => ({ ...sp })), enumerable: true },
                enemies: { get: () => this.sim.enemies.map((e) => ({ ...e })), enumerable: true },
                state: {
                    enumerable: true,
                    get: () => ({
                        outcome: this.sim.outcome,
                        mode: this.sim.mode,
                        stage: this.sim.stage.number,
                        meters: simMeters(this.sim),
                        viewTop: this.sim.viewTop,
                        player: { ...this.sim.player },
                        platforms: this.sim.platforms.length,
                        bullets: this.sim.field.bullets.length,
                        warns: this.sim.field.warns.length,
                        lives: this.sim.lives,
                        invuln: this.sim.invuln,
                        hitCause: this.sim.hitCause,
                        barrier: this.sim.barrier,
                        items: this.sim.items.map((it) => ({ ...it })),
                    }),
                },
            });
            if (isDemo) {
                // QA only: the demo's own read-only snapshot (never part of the production bundle).
                (window as unknown as { __qaDemo?: unknown }).__qaDemo = qa;
            } else {
                Object.assign(qa, {
                press: () => this.pending++,
                // Restart Game on another stage (dev QA only; invalid values are ignored).
                gotoStage: (n: unknown) => {
                    const stage = resolveStage(n, STAGES.length);
                    if (stage !== null) this.scene.restart({ stage });
                },
                // Set the lives (clamped to 0..LIVES) to show the hurt states and the heal item.
                lives: (n: number) => {
                    this.sim.lives = Math.max(0, Math.min(LIVES, n));
                },
                // Give the barrier (for screenshots of its ring and of a blocked hit).
                barrier: () => {
                    this.sim.barrier = true;
                },
                // Put a bullet on the player (costs a life on the next frame; ends the run only on the last life).
                hit: () => {
                    const p = this.sim.player;
                    this.sim.field.bullets.push({ x: p.x, y: p.y - 10, vx: 0, vy: 0 });
                },
                // Drop the player below the bottom edge of the view (ends the run left behind).
                leftBehind: () => {
                    this.sim.player.y = this.sim.viewTop + this.sim.height + PLAYER_H + 5;
                    this.sim.player.onGround = false;
                },
                // Jump the player to a height (metres) in the air, to reach the goal quickly.
                warp: (m: number) => {
                    const s = this.sim;
                    s.player.y = s.startY - m * PX_PER_METER;
                    s.player.vy = 0;
                    s.highestFeetY = Math.min(s.highestFeetY, s.player.y);
                    s.viewTop = Math.max(s.goalY - GOAL_VIEW_MARGIN, s.player.y - s.height * 0.6);
                    s.field.bullets.length = 0;
                    s.field.warns.length = 0;
                },
                // Straight, diagonal, homing, wobbling and speed-changing warnings and bullets side by side
                // (for the look comparison; stages 2 and 3).
                showKinds: () => {
                    const s = this.sim;
                    const y = s.viewTop + 130;
                    s.field.warns.length = 0;
                    s.field.bullets.length = 0;
                    s.field.warns.push(
                        { x: 50, vx: 0, vy: 200, t: 0.8 },
                        { x: 120, vx: 110, vy: 200, t: 0.8 },
                        { x: 185, vx: 0, vy: 200, t: 0.8, homing: true },
                        { x: 245, vx: 0, vy: 200, t: 0.8, wobble: true },
                        { x: 310, vx: 0, vy: 200, t: 0.8, stop: true },
                    );
                    s.field.bullets.push(
                        { x: 50, y, vx: 0, vy: 200 },
                        { x: 120, y, vx: 110, vy: 200 },
                        { x: 185, y, vx: 0, vy: 200, homingLeft: HOMING_TURN_SEC },
                        { x: 245, y, vx: 0, vy: 200, wobble: { x0: 245, age: 0 } },
                        { x: 310, y, vx: 0, vy: 200, stop: { phase: 'to-stop', left: 0 } },
                    );
                },
                });
                (window as unknown as { __qa: unknown }).__qa = qa;
            }
        }
    }

    // --- hooks the Title's demo Scene (a subclass) replaces; Game itself keeps these as they are ---

    /** The hint under the start ground; the demo draws none of it. */
    protected addHints(cx: number): void {
        HINT_LINES.forEach((line, i) => {
            const y = this.sim.startY + (i === 0 ? HINT_OFFSET_1 : HINT_OFFSET_2);
            addLabel(this, cx, y, line, FONT_HINT, COLOR.sub).setDepth(DEPTH.hint);
        });
    }

    /** The HUD texts (height, hearts); the demo draws none of them. */
    protected createHud(): void {
        this.hud = this.add
            .text(HUD_X, HUD_Y, hudText(0, this.sim.stage, this.sim.mode), { fontFamily: UI_FONT, fontSize: `${FONT_HUD}px`, color: COLOR.text })
            .setScrollFactor(0)
            .setDepth(DEPTH.hud);
        const heartStyle = { fontFamily: UI_FONT, fontSize: `${FONT_LIVES}px` };
        this.heartsLost = this.add
            .text(SCREEN_WIDTH - LIVES_X_MARGIN, LIVES_Y, '', { ...heartStyle, color: COLOR.livesLost })
            .setOrigin(1, 0)
            .setScrollFactor(0)
            .setDepth(DEPTH.hud);
        this.heartsKept = this.add
            .text(0, LIVES_Y, '', { ...heartStyle, color: COLOR.livesKept })
            .setOrigin(1, 0)
            .setScrollFactor(0)
            .setDepth(DEPTH.hud);
        this.shownLives = -1;
    }

    /** Keyboard, pointers, the pause layer and the rotate notice; the demo listens to nothing. */
    protected setupControls(): void {
        this.createPauseLayer();
        this.guard = new RotateGuard(this, () => {
            // Whatever the fingers were doing is over: no stuck swipe, no half-made tap.
            this.touch.clear();
        });
        this.exit = new SceneExit(this);
        this.cursors = this.input.keyboard!.createCursorKeys();
        onKeyDown(this, (key) => {
            // The pause (or the rotate notice) may take the press: a resume key is not an action.
            if (!pauseKeyDown(this.pause, key, this.guard.active)) return;
            if ((key === ' ' || key === 'ArrowUp') && this.accepting()) this.pending++;
        });
        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.on('pointerupoutside', this.onUp, this);
        // A finger lifted while the window was not looking never reports its release: forget them all.
        this.game.events.on(Core.Events.BLUR, this.onBlur, this);
        // The page going hidden or the window losing focus pauses the run until the player resumes it.
        bindPauseTriggers(this, this.pause);
        // No camera clean-up here: Phaser shuts the camera manager down first (and destroying a camera resets
        // its effects); `create` resets the shake at the start of the next run.
        this.events.once('shutdown', () => {
            this.game.events.off(Core.Events.BLUR, this.onBlur, this);
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointermove', this.onMove, this);
            this.input.off('pointerup', this.onUp, this);
            this.input.off('pointerupoutside', this.onUp, this);
        });
    }

    /** The HUD values of the frame; the demo draws none of them. */
    protected drawHud(): void {
        const s = this.sim;
        this.hud.setText(hudText(displayMeters(simMeters(s), s.stage, s.mode), s.stage, s.mode));
        this.renderLives();
    }

    /** The pause veil: a dark layer with the title and the hint, in screen space. */
    private createPauseLayer() {
        const { width, height } = this.scale.gameSize;
        const text = (y: number, content: string, size: number, color: string = COLOR.text) => ({
            x: width / 2,
            y,
            text: content,
            style: { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: DEPTH.pause,
            title: text(height / 2 - FONT_PAUSE_TITLE / 2, '一時停止', FONT_PAUSE_TITLE),
            hint: text(height / 2 + FONT_PAUSE_HINT, 'タップかキーで再開', FONT_PAUSE_HINT, COLOR.sub),
        });
    }

    /** Input counts only while playing, not paused, and with no rotate notice. */
    private accepting(): boolean {
        return !this.guard.active && !this.pause.isPaused && !this.sim.outcome;
    }

    private onBlur() {
        this.touch.clear();
    }

    private onDown(p: Input.Pointer) {
        if (!p.wasTouch && !p.leftButtonDown()) return; // only a touch or the left mouse button plays or resumes
        // A tap while paused resumes (and is that finger's only act); under the rotate notice it does not.
        if (!acceptPointerDown(this.pause, this.guard.active)) return;
        if (!this.accepting()) return;
        // Phaser's own down / up times come from the browser event: a stalled frame must not turn a long press
        // into a tap, and both ends of a press use the same clock.
        this.pending += this.touch.down(p.id, p.x, p.y, p.downTime);
    }

    private onMove(p: Input.Pointer) {
        if (this.accepting()) this.touch.move(p.id, p.x, p.y);
    }

    private onUp(p: Input.Pointer) {
        if (!p.wasTouch && p.button !== 0) return;
        if (p.wasCanceled) this.touch.cancel(p.id);
        else if (this.accepting()) this.pending += this.touch.up(p.id, p.upTime);
        else this.touch.cancel(p.id);
    }

    private keyDir(): number {
        return (this.cursors.right.isDown ? 1 : 0) - (this.cursors.left.isDown ? 1 : 0);
    }

    update(_time: number, deltaMs: number) {
        if (this.guard.active) return; // the notice holds the clock
        const dt = this.pause.frame(deltaMs);
        this.syncPauseLayer();
        if (this.pause.isPaused) return; // time stands still; the last frame stays on screen
        this.fx += dt;
        if (!this.sim.outcome) {
            const actions = this.pending;
            this.pending = 0;
            const p = this.sim.player;
            const before = { x: p.x, y: p.y, onGround: p.onGround, vy: p.vy };
            const livesBefore = this.sim.lives;
            stepSim(this.sim, combineDir(this.keyDir(), this.touch.dir), actions, dt, Math.random);
            this.moveEffects(before);
            // A hit that leaves lives: a small shake (a run that ends has its own cue).
            if (shouldHitShake(livesBefore, this.sim.lives, this.sim.outcome)) {
                this.cameras.main.shake(HIT_SHAKE_MS, HIT_SHAKE_INTENSITY);
            }
            if (this.sim.outcome) {
                this.touch.clear();
                this.pending = 0;
                this.startEnding(this.sim.outcome);
            }
        } else {
            this.endingFor += dt;
            if (this.endingFor >= RESULT_DELAY) {
                this.exit.to('Result', {
                    outcome: this.sim.outcome,
                    meters: displayMeters(simMeters(this.sim), this.sim.stage, this.sim.mode),
                    stage: this.sim.stage.number,
                    mode: this.sim.mode,
                    cause: this.sim.hitCause ?? 'bullet',
                });
            }
        }
        this.render();
    }

    /** Shows the veil while paused; when the pause begins, drops the input in flight and the shake. */
    private syncPauseLayer() {
        this.pauseLayer.setVisible(this.pause.isPaused);
        if (!this.pause.pausedThisFrame) return;
        this.pending = 0;
        this.sim.pendingActions = 0; // presses waiting for a fixed step are dropped too
        this.touch.clear();
        this.cameras.main.resetFX();
    }

    /** Dust for a jump / landing of the frame that just ran (also on the frame the run ends). */
    protected moveEffects(before: { x: number; y: number; onGround: boolean; vy: number }) {
        const p = this.sim.player;
        const event = moveEvents(before, p);
        if (!event) return;
        // A jump puffs where the feet left the ground, a landing where they arrived.
        const at = event === 'jump' ? before : p;
        this.puffs.push({ x: at.x, y: at.y - 2, t0: this.fx });
        if (this.puffs.length > PUFF_MAX) this.puffs.shift();
    }

    /** The cues of the frame the run ends: a shake after a hit, confetti after a clear. */
    private startEnding(outcome: NonNullable<Sim['outcome']>) {
        if (outcome === 'hit') this.cameras.main.shake(SHAKE_MS, SHAKE_INTENSITY);
        if (outcome === 'clear') {
            this.confettiAt = { x: this.sim.player.x, y: this.sim.player.y - PLAYER_H / 2 };
        }
    }

    protected render() {
        const s = this.sim;
        this.cameras.main.scrollY = s.viewTop;
        this.view.render(s, { fx: this.fx, puffs: this.puffs, endingFor: this.endingFor, confettiAt: this.confettiAt });
        this.drawHud();
    }

    /** The hearts: kept ones in red, lost ones in grey; always LIVES of them, right-aligned. */
    private renderLives() {
        if (this.sim.lives === this.shownLives) return;
        this.shownLives = this.sim.lives;
        const { kept, lost } = livesDisplay(this.sim.lives);
        this.heartsLost.setText(lost);
        this.heartsKept.setText(kept);
        // An empty Text still measures a pixel or so: no lost hearts, no offset.
        this.heartsKept.setX(SCREEN_WIDTH - LIVES_X_MARGIN - (lost ? this.heartsLost.width : 0));
    }



}
