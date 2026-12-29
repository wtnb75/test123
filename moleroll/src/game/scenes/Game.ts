import { Scene, type Input, type Types } from 'phaser';
import { resolveStage } from 'dev-stage';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { FreshPressGate } from 'input';
import { SceneExit } from 'scene';
import {
    BANNER_FONT_PX,
    CAT_PENALTY,
    CLOCK_BONUS_SEC,
    HUD_FONT_PX,
    HUD_MARGIN_PX,
    LOW_TIME_PULSE_SEC,
    LOW_TIME_SCALE,
    MAX_TOUCH_POINTERS,
    STAGE_HUD_FONT_PX,
} from '../params';
import { createPause } from '../logic/pause';
import { PointerTracker, type PointerKind } from '../logic/pointers';
import {
    createRun,
    displaySeconds,
    isLowTime,
    shouldPulseLowTime,
    spin,
    step,
    tap,
    type KeyDir,
    type Outcome,
    type Run,
} from '../logic/run';
import { STAGE_COUNT, stageShape, normalizeStage } from '../logic/stage';
import { arrowFor, hasArrow } from '../logic/arrow';
import { popScreen } from '../logic/hit';
import { dragRotation, isFacing, type Point } from '../logic/math';
import type { Shape } from '../logic/shape';
import { ShapeView } from './ShapeView';
import { floatText, hitRing, shakeForCat } from './effects';
import { addLabel, applyScreenSize, DEPTH, fadeInScene, UI_FONT } from './ui';

export interface ResultData {
    /** The stage that was played (1-based). */
    stage: number;
    outcome: Outcome;
    progress: number;
    timeLeft: number;
}

const HUD_COLOR = '#ffffff';
const LOW_TIME_COLOR = '#ff6b6b';
const CLOCK_TEXT_COLOR = '#7fe3ff';
const PAUSE_DIM_ALPHA = 0.6;
/** DOM key code of Space, the key that whacks the centre. */
const SPACE_KEY_CODE = 32;
/** The stage label sits under the progress text (docs/spec/stages.md "Game の HUD"). */
const STAGE_DY = 40;

export class Game extends Scene {
    private run!: Run;
    private shape!: Shape;
    private view!: ShapeView;
    private tracker = new PointerTracker();
    private origin!: Point;
    private exit!: SceneExit;
    private hudProgress!: Phaser.GameObjects.Text;
    private hudTime!: Phaser.GameObjects.Text;
    private stage = 1;
    private banner!: Phaser.GameObjects.Text;
    private cursors!: Types.Input.Keyboard.CursorKeys;
    /** Auto-pause (docs/spec/pause.md), its veil, and whether the effects are currently held. */
    private pause = createPause();
    private pauseLayer!: Phaser.GameObjects.Container;
    private effectsHeld = false;
    /** What the HUD texts currently show (-1: nothing yet). */
    private shownProgress = -1;
    private shownSeconds = -1;
    /** Reused every update. */
    private readonly keys: KeyDir = { x: 0, y: 0 };
    /** Arrows held through a pause count only once pressed again. */
    private gate = new FreshPressGate();

    constructor() {
        super('Game');
    }

    /** Scene start data: the stage number (1-based; missing or invalid means stage 1). */
    init(data: { stage?: number }) {
        this.stage = normalizeStage(data?.stage);
    }

    create() {
        const { width, height } = applyScreenSize(this);
        fadeInScene(this);
        this.origin = { x: width / 2, y: height / 2 };
        this.run = createRun(this.stage);
        this.shape = stageShape(this.stage);
        this.tracker.reset();
        this.exit = new SceneExit(this);
        this.shownProgress = -1;
        this.shownSeconds = -1;

        this.view = new ShapeView(this, this.shape, this.origin);
        const hud = { fontFamily: UI_FONT, fontSize: `${HUD_FONT_PX}px`, color: HUD_COLOR };
        this.hudProgress = this.add.text(HUD_MARGIN_PX, HUD_MARGIN_PX, '', hud).setDepth(DEPTH.hud);
        this.add
            .text(HUD_MARGIN_PX, HUD_MARGIN_PX + STAGE_DY, `STAGE ${this.run.stage}`, {
                ...hud,
                fontSize: `${STAGE_HUD_FONT_PX}px`,
            })
            .setDepth(DEPTH.hud);
        this.hudTime = this.add
            .text(width - HUD_MARGIN_PX, HUD_MARGIN_PX, '', hud)
            .setOrigin(1, 0)
            .setDepth(DEPTH.hud);
        this.banner = addLabel(this, this.origin.x, this.origin.y, '', BANNER_FONT_PX)
            .setBackgroundColor('#000000aa')
            .setPadding(20, 16)
            .setDepth(DEPTH.banner)
            .setVisible(false);

        this.setupInput();
        this.createPauseLayer(width, height);
        this.syncHud();
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle.
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => ({
                    scene: 'Game',
                    stage: this.run.stage,
                    gotoStage: (n: unknown) => {
                        const stage = resolveStage(n, STAGE_COUNT);
                        if (stage !== null) this.scene.restart({ stage });
                    },
                    phase: this.run.phase,
                    outcome: this.run.outcome,
                    progress: this.run.progress,
                    timeLeft: this.run.timeLeft,
                    paused: this.pause.isPaused,
                    origin: this.origin,
                    rot: this.run.rot,
                    size: { width: this.scale.gameSize.width, height: this.scale.gameSize.height },
                    pops: this.run.pops.map((p) => {
                        const at = popScreen(p, this.run.rot, this.origin);
                        return {
                            hole: p.hole.id,
                            kind: p.kind,
                            decoy: p.decoy,
                            age: p.age,
                            x: at.x,
                            y: at.y,
                            visible: isFacing(this.run.rot, p.hole),
                            arrow: hasArrow(p, this.run.rot) ? arrowFor(p, this.run.rot, this.origin) : null,
                        };
                    }),
                }),
            });
        }
    }

    private setupInput() {
        // Mouse + pointer1 exist; add the rest of the touch pointers (once: a restart reuses them).
        const need = 1 + MAX_TOUCH_POINTERS - this.input.manager.pointers.length;
        if (need > 0) this.input.addPointer(need);
        this.cursors = this.input.keyboard!.createCursorKeys();
        this.gate = new FreshPressGate(); // a restart reuses the Scene
        this.input.keyboard!.on('keydown', this.onKey, this);

        const up = (p: Input.Pointer) => this.onUp(p, true);
        const upOutside = (p: Input.Pointer) => this.onUp(p, false);
        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', up);
        this.input.on('pointerupoutside', upOutside);
        this.events.once('shutdown', () => {
            this.input.keyboard!.off('keydown', this.onKey, this);
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointermove', this.onMove, this);
            this.input.off('pointerup', up);
            this.input.off('pointerupoutside', upOutside);
        });
    }

    /** Whether the pointer with this id is still pressed (a release may never reach us). */
    private pressed = (id: number): boolean => {
        const p = this.input.manager.pointers[id];
        if (!p) return false;
        return p.wasTouch ? p.isDown : p.leftButtonDown();
    };

    private kindOf = (p: Input.Pointer): PointerKind => (p.wasTouch ? 'touch' : 'mouse');

    private createPauseLayer(width: number, height: number) {
        // The Scene instance is reused, so every start begins unpaused.
        this.pause = createPause();
        this.effectsHeld = false;
        bindPauseTriggers(this, this.pause);
        const text = (y: number, content: string, fontSize: number) => ({
            x: width / 2,
            y,
            text: content,
            style: { fontFamily: UI_FONT, fontSize: `${fontSize}px`, color: HUD_COLOR },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: DEPTH.pause,
            title: text(height / 2 - 30, 'PAUSED', 48),
            hint: text(height / 2 + 30, 'タップか Space / Enter で再開', 26),
        });
    }

    /** A fresh Space whacks the centre; while paused, Space or Enter only resumes. */
    private onKey(event: { keyCode: number; repeat: boolean }) {
        this.gate.noteKeyDown(event.keyCode, event.repeat);
        if (this.pause.acceptKeyDown(event.keyCode, event.repeat) && event.keyCode === SPACE_KEY_CODE) {
            this.doTap(this.origin.x, this.origin.y);
        }
    }

    private onDown(p: Input.Pointer) {
        // Before the phase check: a pause during the ending is resumed by a tap too.
        if (!p.wasTouch && p.button !== 0) return; // the mouse: left button only
        if (!this.pause.acceptPointerDown()) return;
        if (this.run.phase !== 'playing') return;
        this.tracker.down(p.id, p.x, p.y, this.kindOf(p), this.pressed);
    }

    private onMove(p: Input.Pointer) {
        if (this.pause.takesInput || this.run.phase !== 'playing') return;
        const drag = this.tracker.move(p.id, p.x, p.y, this.pressed);
        if (!drag) return;
        const { ay, ax } = dragRotation(drag.dx, drag.dy);
        spin(this.run, ay, ax);
    }

    private onUp(p: Input.Pointer, overCanvas: boolean) {
        if (this.pause.takesInput) return;
        if (!p.wasTouch && p.button !== 0) return; // the mouse: left button only
        // A touch that began on the canvas reports its release there even when the finger left it (black bars).
        const { width, height } = this.scale.gameSize;
        const inside = overCanvas && !p.wasCanceled && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
        const t = this.tracker.up(p.id, p.x, p.y, inside);
        if (t) this.doTap(t.x, t.y);
    }

    private doTap(x: number, y: number) {
        const hit = tap(this.run, x, y, this.origin);
        if (!hit) return;
        if (hit.kind === 'mole') {
            hitRing(this, hit.at.x, hit.at.y);
            floatText(this, hit.at.x, hit.at.y, '+1', '#ffe066');
        } else if (hit.kind === 'cat') {
            floatText(this, hit.at.x, hit.at.y, `−${CAT_PENALTY}`, '#ff6b6b');
            shakeForCat(this);
        } else {
            floatText(this, hit.at.x, hit.at.y, `+${CLOCK_BONUS_SEC}秒`, CLOCK_TEXT_COLOR);
        }
    }

    /** Holds or releases the effects and drops the input in flight as the pause begins or ends. */
    private syncPause() {
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        if (paused === this.effectsHeld) return;
        this.effectsHeld = paused;
        for (const tween of this.tweens.getTweens()) {
            if (paused) tween.pause();
            else tween.resume();
        }
        if (!paused) return;
        this.tracker.reset();
        this.input.keyboard?.resetKeys();
        this.gate.requireFreshPress();
        this.cameras.main.shakeEffect.reset();
    }

    update(_time: number, deltaMs: number) {
        const dt = this.pause.frame(deltaMs);
        this.syncPause();
        if (this.pause.isPaused) return; // the last frame stays on screen under the veil
        const keys = this.keys;
        const { left, right, up, down } = this.cursors;
        keys.x = (this.gate.isHeld(right) ? 1 : 0) - (this.gate.isHeld(left) ? 1 : 0);
        keys.y = (this.gate.isHeld(down) ? 1 : 0) - (this.gate.isHeld(up) ? 1 : 0);
        const event = step(this.run, dt, keys, this.shape, Math.random);
        if (event === 'ended') this.beginEnding();
        else if (event === 'finished') {
            this.exit.to('Result', {
                stage: this.run.stage,
                outcome: this.run.outcome ?? 'fail',
                progress: this.run.progress,
                timeLeft: this.run.timeLeft,
            } satisfies ResultData);
        }
        this.view.draw(this.run);
        this.syncHud();
    }

    private beginEnding() {
        this.tracker.reset();
        this.banner.setText(this.run.outcome === 'clear' ? 'クリア！' : 'タイムアップ！').setVisible(true);
    }

    private pulseTime() {
        this.tweens.killTweensOf(this.hudTime);
        this.hudTime.setScale(LOW_TIME_SCALE);
        this.tweens.add({ targets: this.hudTime, scale: 1, duration: LOW_TIME_PULSE_SEC * 1000, ease: 'Linear' });
    }

    private syncHud() {
        // Compare numbers; build the strings only when one changed.
        const seconds = displaySeconds(this.run.timeLeft);
        if (this.shownProgress !== this.run.progress) {
            this.shownProgress = this.run.progress;
            this.hudProgress.setText(`モグラ ${this.run.progress}/${this.run.params.norma}`);
        }
        if (this.shownSeconds !== seconds) {
            const previous = this.shownSeconds;
            this.shownSeconds = seconds;
            this.hudTime.setText(`${seconds}秒`);
            if (isLowTime(seconds)) {
                this.hudTime.setColor(LOW_TIME_COLOR);
                // Each drop from the limit down pops the text up and back (the right edge stays: origin (1, 0)).
                if (shouldPulseLowTime(previous, seconds)) this.pulseTime();
            } else {
                this.hudTime.setColor(HUD_COLOR);
            }
        }
    }
}
