import { GameObjects, Input, Scene, Types } from 'phaser';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { SceneExit } from 'scene';
import {
    FIELD_LEFT,
    FIELD_RIGHT,
    FIELD_TOP,
    FRAME_WIDTH,
    HUD_FONT_SIZE,
    PADDLE_BOTTOM_MARGIN,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
    PAUSE_DIM_ALPHA,
    PAUSE_HINT_OFFSET_Y,
    PAUSE_ICON_RADIUS,
    PAUSE_TITLE_FONT_SIZE,
    PAUSE_TITLE_OFFSET_Y,
    SCREEN_WIDTH,
    SHAKE_DURATION,
    SHAKE_INTENSITY,
    DEV_MAX_WAVE,
} from '../params';
import { shouldHideHint } from '../logic/hud';
import { paddleWidth } from '../logic/items';
import { clampPaddle, nextPaddleX } from '../logic/paddle';
import { createPause, TouchGate } from '../logic/pause';
import { createRun, stepRun, type Run } from '../logic/run';
import { AimView } from './aimView';
import { fadeInScene, GameFx } from './effects';
import { FormationView } from './formationView';
import { ItemView } from './itemView';
import { ObstacleView } from './obstacleView';
import type { ResultData } from './Result';
import {
    addLabel,
    applyScreenSize,
    DEPTH,
    drawPlayIcon,
    ENEMY_RED,
    FRAME_COLOR,
    HUD_MARGIN,
    HUD_Y,
    makeTextures,
    myBallTexture,
    RotateGuard,
    TEX,
    SHAKE_BLEED,
    UI_FONT,
} from './ui';
import { resolveStage } from 'dev-stage';

export class Game extends Scene {
    private run!: Run;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private paddle!: GameObjects.Image;
    private paddleX = SCREEN_WIDTH / 2;
    /** x of a pointer that touched or moved since the last frame; consumed by update. */
    private pointerX: number | null = null;
    private keys!: Types.Input.Keyboard.CursorKeys;
    private formationView!: FormationView;
    private obstacleView!: ObstacleView;
    private itemView!: ItemView;
    /** Width the paddle sprite was last sized to (the wide item changes it). */
    private shownPaddleWidth = PADDLE_WIDTH;
    private ballSprites = new Map<number, GameObjects.Image>();
    private waveText!: GameObjects.Text;
    private scoreText!: GameObjects.Text;
    private centerText!: GameObjects.Text;
    private fx!: GameFx;
    private aimView!: AimView;
    private hideHint!: () => void;
    /** Seconds of play so far (stops while the rotate prompt is up), for the paddle hint. */
    private elapsed = 0;
    private hintDone = false;
    private shownWave = -1;
    private shownScore = -1;
    private shownClear = false;
    private pause = createPause();
    private touches = new TouchGate();
    /** Veil and texts shown over the field while auto-paused. */
    private pauseLayer!: GameObjects.Container;

    constructor() {
        super('Game');
    }

    create(data?: { wave?: number }) {
        const { height } = applyScreenSize(this);
        makeTextures(this);
        this.run = createRun(height, undefined, data?.wave);
        this.paddleX = SCREEN_WIDTH / 2;
        this.pointerX = null;
        this.ballSprites.clear();
        this.shownWave = this.shownScore = -1;
        this.shownClear = false;
        this.elapsed = 0;
        this.hintDone = false;
        this.pause = createPause();
        this.touches = new TouchGate();
        fadeInScene(this);

        this.drawFrame(height);
        this.drawDangerLine();
        this.aimView = new AimView(this);
        this.obstacleView = new ObstacleView(this, (s) => s.setDepth(DEPTH.obstacle));
        this.obstacleView.reset(this.run);
        this.itemView = new ItemView(this, (s) => s.setDepth(DEPTH.item));
        this.itemView.reset(this.run);
        this.paddle = this.add.image(this.paddleX, this.run.paddleY, TEX.paddle).setDepth(DEPTH.paddle);
        this.shownPaddleWidth = PADDLE_WIDTH;
        this.fx = new GameFx(this, this.paddle, HUD_Y);
        this.hideHint = this.fx.hint(height - PADDLE_BOTTOM_MARGIN / 2);
        this.createHud();
        this.formationView = new FormationView(this, (s) => s.setDepth(DEPTH.formation), true);
        this.formationView.reset(this.run);

        this.keys = this.input.keyboard!.createCursorKeys();
        this.input.on('pointerdown', this.onPointerDown, this);
        this.input.on('pointermove', this.onPointerMove, this);
        this.input.on('pointerup', this.onPointerUp, this);
        this.input.on('pointerupoutside', this.onPointerUp, this);
        this.input.keyboard!.on('keydown', this.onKeyDown, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onPointerDown, this);
            this.input.off('pointermove', this.onPointerMove, this);
            this.input.off('pointerup', this.onPointerUp, this);
            this.input.off('pointerupoutside', this.onPointerUp, this);
            this.input.keyboard?.off('keydown', this.onKeyDown, this);
        });
        bindPauseTriggers(this, this.pause);
        this.createPauseLayer(height);
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        this.exposeQa();
    }

    /**
     * The playfield walls: balls bounce on their inner faces (FIELD_LEFT / FIELD_RIGHT, and FIELD_TOP for the
     * top wall). The side walls run SHAKE_BLEED past the canvas sides and bottom so a camera shake never opens a
     * gap at the edge; the top wall spans the screen (the side walls cover its corners). The bottom stays open.
     */
    private drawFrame(height: number) {
        const top = FIELD_TOP - FRAME_WIDTH;
        const wallHeight = height + SHAKE_BLEED - top;
        this.add
            .graphics()
            .fillStyle(FRAME_COLOR)
            .fillRect(0, top, SCREEN_WIDTH, FRAME_WIDTH)
            .fillRect(-SHAKE_BLEED, top, FIELD_LEFT + SHAKE_BLEED, wallHeight)
            .fillRect(FIELD_RIGHT, top, SCREEN_WIDTH - FIELD_RIGHT + SHAKE_BLEED, wallHeight)
            .setDepth(DEPTH.frame);
    }

    /** A faint red dashed line: the formation's bottom reaching it ends the game. */
    private drawDangerLine() {
        const g = this.add.graphics().fillStyle(ENEMY_RED, 0.45).setDepth(DEPTH.danger);
        const dash = 12;
        const gap = 8;
        for (let x = FIELD_LEFT; x < FIELD_RIGHT; x += dash + gap) {
            g.fillRect(x, this.run.dangerY - 1, Math.min(dash, FIELD_RIGHT - x), 2);
        }
    }

    private createHud() {
        const style = { fontFamily: UI_FONT, fontSize: `${HUD_FONT_SIZE}px`, color: '#ffffff' };
        this.waveText = this.add.text(HUD_MARGIN, HUD_Y, '', style).setOrigin(0, 0.5).setDepth(DEPTH.hud);
        this.scoreText = this.add.text(160, HUD_Y, '', style).setOrigin(0, 0.5).setDepth(DEPTH.hud);
        const { height } = this.scale.gameSize;
        this.centerText = addLabel(this, SCREEN_WIDTH / 2, height / 2, '', HUD_FONT_SIZE).setDepth(DEPTH.center);
        this.updateHud();
    }

    private onPointerDown(p: Input.Pointer) {
        // Under the rotate notice nothing is offered to the pause: the notice takes all input.
        const taken = !this.guard.active && !this.pause.acceptPointerDown();
        // A mouse steers by hovering, so only its resuming click is ignored; a finger waits until it is lifted.
        // Under the notice the pause takes nothing, yet a finger put down while paused still waits.
        if (p.wasTouch) this.touches.press(p.id, taken || this.pause.isPaused);
        if (!taken) this.pointerX = p.x;
    }

    private onPointerMove(p: Input.Pointer) {
        if (!this.pause.isPaused && this.touches.accepts(p.id)) this.pointerX = p.x;
    }

    private onPointerUp(p: Input.Pointer) {
        this.touches.release(p.id);
    }

    private onKeyDown(event: KeyboardEvent) {
        // Game has no key that acts on a press (the arrows are polled), so only the pause listens.
        if (!this.guard.active) this.pause.acceptKeyDown(event.keyCode, event.repeat);
    }

    private createPauseLayer(height: number) {
        const text = (offsetY: number, content: string, size: number, color: string) => ({
            x: SCREEN_WIDTH / 2,
            y: height / 2 + offsetY,
            text: content,
            style: { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width: SCREEN_WIDTH,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: DEPTH.pause,
            title: text(PAUSE_TITLE_OFFSET_Y, 'PAUSE', PAUSE_TITLE_FONT_SIZE, '#ffffff'),
            // The resume hint is the play icon below (no text); the shared overlay still takes a hint slot.
            hint: text(PAUSE_HINT_OFFSET_Y, '', 1, '#aaaaaa'),
        });
        const play = this.add.graphics();
        drawPlayIcon(play, SCREEN_WIDTH / 2, height / 2 + PAUSE_HINT_OFFSET_Y, PAUSE_ICON_RADIUS);
        this.pauseLayer.add(play);
    }

    /** Shows the veil while paused (hiding the centre text under it); drops the input in flight at the start. */
    private syncPause() {
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        this.centerText.setVisible(!paused);
        if (!this.pause.pausedThisFrame) return;
        this.pointerX = null;
        this.touches.block(this.input.manager.pointers.filter((p) => p.isDown && p.wasTouch).map((p) => p.id));
        this.input.keyboard?.resetKeys();
        // A shake running at the stop would leave the veil on a shifted view.
        this.cameras.main.shakeEffect.reset();
    }

    update(_time: number, deltaMs: number) {
        if (this.guard.active) {
            this.pointerX = null;
            return;
        }
        const dt = this.pause.frame(deltaMs);
        this.syncPause();
        if (this.pause.isPaused) {
            this.pointerX = null;
            return; // time stands still; the last frame stays under the veil
        }
        const run = this.run;
        if (run.phase !== 'ending') {
            this.paddleX = nextPaddleX(
                this.paddleX,
                this.pointerX,
                this.keys.left.isDown,
                this.keys.right.isDown,
                dt,
                paddleWidth(run.wideTimer),
            );
        }
        this.pointerX = null;

        stepRun(run, dt, this.paddleX, Math.random);
        this.syncPaddle();
        this.playEffects(dt);
        this.obstacleView.sync(run);
        this.itemView.sync(run);
        this.formationView.sync(run);
        this.syncBalls();
        this.aimView.update(run, this.paddleX);
        this.updateHud();
        if (run.resultReady) {
            const data: ResultData = { score: run.score, wave: run.wave };
            this.exit.to('Result', data);
        }
    }

    /** Effects fed by this frame's result (docs/spec.md "Effects and UI (Game)"). */
    private playEffects(dt: number) {
        const run = this.run;
        for (const k of run.kills) this.fx.kill(k);
        for (const r of run.hits) this.fx.hit(r);
        for (const r of run.swept) this.fx.vanish(r);
        if (run.kills.length > 0) this.fx.scoreBump(this.scoreText, Math.max(...run.kills.map((k) => k.tier)));
        this.fx.catches(run.caught);
        if (run.livesLost > 0) {
            this.cameras.main.shake(SHAKE_DURATION, SHAKE_INTENSITY, true);
        }
        this.fx.syncLives(run.lives, run.livesLost);
        this.elapsed += dt;
        this.fx.pulseGuide(dt);
        const moved = this.paddleX !== SCREEN_WIDTH / 2;
        if (!this.hintDone && (run.phase === 'ending' || shouldHideHint(this.elapsed, moved))) {
            this.hintDone = true;
            this.hideHint();
        }
    }

    /**
     * Keeps the paddle sprite on its centre and its current width: the wide item widens the paddle, and its
     * centre is pulled inside the narrower range [93, 447] as soon as the effect starts.
     */
    private syncPaddle() {
        const width = paddleWidth(this.run.wideTimer);
        this.paddleX = clampPaddle(this.paddleX, width);
        this.paddle.x = this.paddleX;
        if (width !== this.shownPaddleWidth) {
            this.shownPaddleWidth = width;
            this.paddle.setDisplaySize(width, PADDLE_HEIGHT);
        }
    }

    private syncBalls() {
        for (const id of this.run.removedBallIds) {
            this.ballSprites.get(id)?.destroy();
            this.ballSprites.delete(id);
        }
        for (const b of this.run.balls) {
            const tex = b.owner === 'mine' ? myBallTexture(b.tier) : TEX.enemyBall;
            const depth = b.owner === 'mine' ? DEPTH.myBall : DEPTH.enemyBall;
            let s = this.ballSprites.get(b.id);
            if (!s) {
                s = this.add.image(b.x, b.y, tex).setDepth(depth);
                this.ballSprites.set(b.id, s);
            } else if (s.texture.key !== tex) {
                s.setTexture(tex).setDepth(depth);
            }
            s.setPosition(b.x, b.y);
        }
    }

    private updateHud() {
        const run = this.run;
        if (run.wave !== this.shownWave) {
            this.shownWave = run.wave;
            this.waveText.setText(`WAVE ${run.wave}`);
        }
        if (run.score !== this.shownScore) {
            this.shownScore = run.score;
            this.scoreText.setText(`SCORE ${run.score}`);
        }
        const clear = run.phase === 'waveClear';
        if (clear !== this.shownClear) {
            this.shownClear = clear;
            this.centerText.setText(clear ? `WAVE ${run.wave} CLEAR` : '');
            if (clear) this.fx.popCenter(this.centerText);
            else if (run.phase === 'ending') this.fx.stopCenter(this.centerText); // cut a pop still running
        }
    }

    private exposeQa() {
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle: a read-only snapshot for the
            // browser QA scripts (positions are canvas coordinates).
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => ({
                    scene: 'Game',
                    stage: this.run.wave,
                    gotoStage: (n: unknown) => {
                        const wave = resolveStage(n, DEV_MAX_WAVE);
                        if (wave !== null) this.scene.restart({ wave });
                    },
                    phase: this.run.phase,
                    wave: this.run.wave,
                    score: this.run.score,
                    lives: this.run.lives,
                    enemies: this.run.formation.enemies.length,
                    balls: this.run.balls.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, owner: b.owner, tier: b.tier })),
                    paddleX: this.paddleX,
                    paddleY: this.run.paddleY,
                    prompt: this.guard.active,
                    paused: this.pause.isPaused,
                    run: this.run, // live state, so QA can stage a situation
                }),
            });
        }
    }
}
