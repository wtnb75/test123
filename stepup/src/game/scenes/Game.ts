import { Core, type GameObjects, type Input, Scene, type Types } from 'phaser';
import { resolveStage } from 'dev-stage';
import {
    BAR_MARKER_H,
    BAR_MARKER_W,
    BAR_RIGHT,
    BAR_TOP,
    BAR_BOTTOM_MARGIN,
    BAR_W,
    BARRIER_RING_R,
    BULLET_R,
    CONFETTI_COUNT,
    CONFETTI_S,
    CONFETTI_SIZE,
    DANGER_H,
    FONT_HINT,
    FONT_HUD,
    FONT_LIVES,
    FONT_PAUSE_HINT,
    FONT_PAUSE_TITLE,
    GOAL_VIEW_MARGIN,
    HINT_OFFSET_1,
    HIT_SHAKE_INTENSITY,
    HIT_SHAKE_MS,
    HINT_OFFSET_2,
    HOMING_CORE_R,
    HOMING_TURN_SEC,
    HUD_X,
    HUD_Y,
    ITEM_R,
    LIVES,
    LIVES_X_MARGIN,
    LIVES_Y,
    PAUSE_DIM_ALPHA,
    PLAYER_H,
    PLAYER_W,
    PUFF_MAX,
    PX_PER_METER,
    RESULT_DELAY,
    SCREEN_WIDTH,
    SHAKE_INTENSITY,
    SHAKE_MS,
    STAGES,
    WARN_STOP_R,
    WARN_WOBBLE_R,
} from '../params';
import { warnTilt } from '../logic/bullets';
import { displayMeters } from '../logic/difficulty';
import {
    barMarkerY,
    confettiParticle,
    dangerAlpha,
    endingDangerAlpha,
    goalBlinkAlpha,
    invulnAlpha,
    moveEvents,
    platformDrawWidth,
    platformEffectAlpha,
    playerLook,
    pulsedWarnDiamond,
    pulsedWarnMark,
    pulsedWarnTriangle,
    puffOffsets,
    puffParams,
    shouldHitShake,
    warnPulseScale,
} from '../logic/effects';
import { HINT_LINES, hudText, livesDisplay } from '../logic/layout';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { createPause, pauseKeyDown, pausePointerDown } from '../logic/pause';
import { createSim, simMeters, stepSim, type Sim } from '../logic/sim';
import { stageDef } from '../logic/stages';
import { combineDir, TouchTracker } from '../logic/touch';
import {
    addLabel,
    applyScreenSize,
    BG_CSS,
    COLOR,
    DEPTH,
    onKeyDown,
    RotateGuard,
    SceneExit,
    UI_FONT,
} from './ui';

const PLATFORM_COLOR = { ground: COLOR.ground, goal: COLOR.goal, built: COLOR.built } as const;
const PUFF_X = puffOffsets();
const SPIKE_TEETH = 3;
const ENEMY_EYE_R = 2;
// Item looks (docs/spec/items.md; shapes and exact colours are implementation discretion).
const HEAL_MARK_LONG = 12;
const HEAL_MARK_SHORT = 4;
const SHIELD_HALF_W = 8;
const SHIELD_TOP = 9;
const SHIELD_SHOULDER = 1;
const SHIELD_TIP = 10;
const SHIELD_RIM_W = 2;
const BARRIER_RING_W = 3;

/** A barrier item's shield (flat top, pointed bottom): blue fill with a white rim, centred on (x, y). */
function drawShield(g: GameObjects.Graphics, x: number, y: number) {
    const left = x - SHIELD_HALF_W;
    const right = x + SHIELD_HALF_W;
    const top = y - SHIELD_TOP;
    const shoulder = y + SHIELD_SHOULDER;
    const tip = y + SHIELD_TIP;
    g.fillStyle(COLOR.itemBarrier, 1);
    g.fillTriangle(left, top, right, top, right, shoulder);
    g.fillTriangle(left, top, right, shoulder, x, tip);
    g.fillTriangle(left, top, x, tip, left, shoulder);
    g.lineStyle(SHIELD_RIM_W, COLOR.itemRim, 1);
    g.beginPath();
    g.moveTo(left, top);
    g.lineTo(right, top);
    g.lineTo(right, shoulder);
    g.lineTo(x, tip);
    g.lineTo(left, shoulder);
    g.closePath();
    g.strokePath();
}

/** A dust puff: where the feet were and the effect-clock time it started. */
interface Puff {
    x: number;
    y: number;
    t0: number;
}

export class Game extends Scene {
    private sim!: Sim;
    private touch = new TouchTracker();
    private pause = createPause();
    /** Veil and texts over the world and HUD while auto-paused. */
    private pauseLayer!: GameObjects.Container;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private cursors!: Types.Input.Keyboard.CursorKeys;
    private world!: GameObjects.Graphics;
    private overlay!: GameObjects.Graphics;
    private warnLayer!: GameObjects.Graphics;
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
    private fx = 0;
    private puffs: Puff[] = [];
    /** Where the confetti starts (set when the run ends with a clear). */
    private confettiAt: { x: number; y: number } | null = null;

    constructor() {
        super('Game');
    }

    create(data: { stage?: number } = {}) {
        // The logical size is decided here and stays for Game and Result.
        const { height } = applyScreenSize(this);
        this.sim = createSim(height, stageDef(data.stage));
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
        HINT_LINES.forEach((line, i) => {
            const y = this.sim.startY + (i === 0 ? HINT_OFFSET_1 : HINT_OFFSET_2);
            addLabel(this, cx, y, line, FONT_HINT, COLOR.sub).setDepth(DEPTH.hint);
        });
        this.world = this.add.graphics().setDepth(DEPTH.world);
        this.overlay = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.overlay);
        this.warnLayer = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.warn);
        this.hud = this.add
            .text(HUD_X, HUD_Y, hudText(0, this.sim.stage), { fontFamily: UI_FONT, fontSize: `${FONT_HUD}px`, color: COLOR.text })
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

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Game' },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                guard: { get: () => this.guard.active },
                walls: { get: () => this.sim.walls.map((w) => ({ ...w })) },
                spikes: { get: () => this.sim.spikes.map((sp) => ({ ...sp })) },
                enemies: { get: () => this.sim.enemies.map((e) => ({ ...e })) },
                state: {
                    get: () => ({
                        outcome: this.sim.outcome,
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
        if (pausePointerDown(this.pause, this.guard.active)) return;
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
                    meters: displayMeters(simMeters(this.sim), this.sim.stage),
                    stage: this.sim.stage.number,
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
        this.touch.clear();
        this.cameras.main.resetFX();
    }

    /** Dust for a jump / landing of the frame that just ran (also on the frame the run ends). */
    private moveEffects(before: { x: number; y: number; onGround: boolean; vy: number }) {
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

    private render() {
        const s = this.sim;
        this.cameras.main.scrollY = s.viewTop;
        this.renderWorld();
        this.renderOverlay();
        this.hud.setText(hudText(displayMeters(simMeters(s), s.stage), s.stage));
        this.renderLives();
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

    /** Platforms, dust, bullets, the player and confetti, in world coordinates. */
    private renderWorld() {
        const s = this.sim;
        const ending = s.outcome !== null;
        const g = this.world;
        g.clear();
        g.fillStyle(COLOR.wall, 1);
        for (const w of s.walls) g.fillRect(w.x, w.y, w.w, w.h);
        for (const p of s.platforms) {
            const blinking = ending && s.outcome === 'clear' && p.kind === 'goal';
            const alpha = blinking ? goalBlinkAlpha(this.endingFor) : platformEffectAlpha(p);
            const w = p.kind === 'built' ? platformDrawWidth(p.age) : p.w;
            g.fillStyle(PLATFORM_COLOR[p.kind], alpha);
            g.fillRect(p.x - w / 2, p.y, w, p.h);
        }
        g.fillStyle(COLOR.spike, 1);
        for (const sp of s.spikes) {
            const tooth = sp.w / SPIKE_TEETH;
            for (let i = 0; i < SPIKE_TEETH; i++) {
                const left = sp.x + i * tooth;
                g.fillTriangle(left, sp.y + sp.h, left + tooth / 2, sp.y, left + tooth, sp.y + sp.h);
            }
        }
        g.fillStyle(COLOR.enemy, 1);
        for (const e of s.enemies) g.fillRect(e.x - e.w / 2, e.y, e.w, e.h);
        g.fillStyle(COLOR.enemyEye, 1);
        for (const e of s.enemies) {
            const lead = e.vx >= 0 ? 3 : -3;
            const eyeY = e.y + e.h * 0.35;
            g.fillCircle(e.x + lead - 3, eyeY, ENEMY_EYE_R);
            g.fillCircle(e.x + lead + 3, eyeY, ENEMY_EYE_R);
        }
        for (const item of s.items) {
            if (item.kind === 'heal') {
                g.fillStyle(COLOR.itemHeal, 1);
                g.fillCircle(item.x, item.y, ITEM_R);
                g.fillStyle(COLOR.itemRim, 1);
                g.fillRect(item.x - HEAL_MARK_LONG / 2, item.y - HEAL_MARK_SHORT / 2, HEAL_MARK_LONG, HEAL_MARK_SHORT);
                g.fillRect(item.x - HEAL_MARK_SHORT / 2, item.y - HEAL_MARK_LONG / 2, HEAL_MARK_SHORT, HEAL_MARK_LONG);
            } else {
                drawShield(g, item.x, item.y);
            }
        }
        for (let i = this.puffs.length - 1; i >= 0; i--) {
            const look = puffParams(this.fx - this.puffs[i].t0);
            if (!look) {
                this.puffs.splice(i, 1);
                continue;
            }
            g.fillStyle(COLOR.puff, look.alpha);
            for (const dx of PUFF_X) g.fillCircle(this.puffs[i].x + dx, this.puffs[i].y, look.radius);
        }
        for (const b of s.field.bullets) {
            if (b.homingLeft !== undefined) continue;
            g.fillStyle(b.wobble ? COLOR.wobble : b.stop ? COLOR.stop : COLOR.bullet, 1);
            g.fillCircle(b.x, b.y, BULLET_R);
        }
        for (const b of s.field.bullets) {
            if (b.homingLeft === undefined) continue;
            g.fillStyle(COLOR.homing, 1);
            g.fillCircle(b.x, b.y, BULLET_R);
            g.fillStyle(COLOR.homingCore, 1);
            g.fillCircle(b.x, b.y, HOMING_CORE_R);
        }
        const look = playerLook(s.outcome, this.endingFor);
        g.fillStyle(look === 'red' ? COLOR.playerHit : COLOR.player, s.outcome ? 1 : invulnAlpha(s.invuln));
        g.fillRect(s.player.x - PLAYER_W / 2, s.player.y - PLAYER_H, PLAYER_W, PLAYER_H);
        if (s.barrier) {
            g.lineStyle(BARRIER_RING_W, COLOR.barrierRing, 1);
            g.strokeCircle(s.player.x, s.player.y - PLAYER_H / 2, BARRIER_RING_R);
        }
        this.renderConfetti(g);
    }

    private renderConfetti(g: GameObjects.Graphics) {
        const at = this.confettiAt;
        if (!at || this.endingFor >= CONFETTI_S) return;
        for (let i = 0; i < CONFETTI_COUNT; i++) {
            const c = confettiParticle(i, this.endingFor);
            g.fillStyle(COLOR.confetti[i % COLOR.confetti.length], c.alpha);
            g.fillRect(at.x + c.x - CONFETTI_SIZE / 2, at.y + c.y - CONFETTI_SIZE / 2, CONFETTI_SIZE, CONFETTI_SIZE);
        }
    }

    /** Screen-fixed cues: the bottom band, the progress bar, and the warning marks. */
    private renderOverlay() {
        const s = this.sim;
        const height = this.scale.gameSize.height;
        const o = this.overlay;
        o.clear();
        const bandAlpha =
            s.outcome === 'left-behind'
                ? endingDangerAlpha(this.endingFor)
                : dangerAlpha(s.player.y, s.viewTop + s.height);
        if (bandAlpha > 0) {
            o.fillStyle(COLOR.bullet, bandAlpha);
            o.fillRect(0, height - DANGER_H, SCREEN_WIDTH, DANGER_H);
        }
        const barX = SCREEN_WIDTH - BAR_RIGHT - BAR_W;
        const centreX = barX + BAR_W / 2;
        o.fillStyle(COLOR.barTrack, 0.25);
        o.fillRect(barX, BAR_TOP, BAR_W, height - BAR_BOTTOM_MARGIN - BAR_TOP);
        o.fillStyle(COLOR.goal, 1);
        o.fillRect(centreX - BAR_MARKER_W / 2, BAR_TOP - BAR_MARKER_H / 2, BAR_MARKER_W, BAR_MARKER_H);
        o.fillStyle(COLOR.barMarker, 1);
        o.fillRect(centreX - BAR_MARKER_W / 2, barMarkerY(simMeters(s), height, s.stage.goalMeters) - BAR_MARKER_H / 2, BAR_MARKER_W, BAR_MARKER_H);

        const w = this.warnLayer;
        w.clear();
        for (const warn of s.field.warns) {
            const scale = warnPulseScale(warn.t);
            if (warn.homing) {
                w.fillStyle(COLOR.homing, 0.85);
                const [a, b, c, d] = pulsedWarnDiamond(warn.x, scale);
                w.fillTriangle(a[0], a[1], b[0], b[1], c[0], c[1]);
                w.fillTriangle(a[0], a[1], c[0], c[1], d[0], d[1]);
            } else if (warn.wobble) {
                const m = pulsedWarnMark(warn.x, WARN_WOBBLE_R, scale);
                w.fillStyle(COLOR.wobble, 0.85);
                w.fillCircle(m.x, m.y, m.half);
            } else if (warn.stop) {
                const m = pulsedWarnMark(warn.x, WARN_STOP_R, scale);
                w.fillStyle(COLOR.stop, 0.85);
                w.fillRect(m.x - m.half, m.y - m.half, m.half * 2, m.half * 2);
            } else {
                w.fillStyle(COLOR.bullet, 0.75);
                const [a, b, c] = pulsedWarnTriangle(warn.x, warnTilt(warn), scale);
                w.fillTriangle(a[0], a[1], b[0], b[1], c[0], c[1]);
            }
        }
    }
}
