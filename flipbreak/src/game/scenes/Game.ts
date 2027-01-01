import { Core, Scene, type GameObjects } from 'phaser';
import { SceneExit } from 'scene';
import {
    BALL_R,
    CHARGE_BAR_MAX,
    CHARGE_BAR_W,
    CHARGE_MARK,
    CLEAR_FONT_SIZE,
    CLEAR_POP_DURATION,
    CLEAR_POP_FROM,
    DEFLECTOR_X,
    FIELD_W,
    FLIPPER_R,
    H,
    GUIDE_FINGER_R,
    HARD_BLOCK_HITS,
    HARD_COLOR,
    HARD_DAMAGED_COLOR,
    HUD_FONT_SIZE,
    HUD_ROW_H,
    HUD_X,
    HUD_Y,
    LANE_BALL_X,
    LANE_FLOOR_Y,
    LANE_X,
    LIVES,
    MULTI_BALL_MAX,
    PAUSE_DIM_ALPHA,
    PAUSE_HINT_Y,
    PAUSE_ICON_RADIUS,
    PAUSE_TITLE_FONT_SIZE,
    PAUSE_TITLE_Y,
    SPECIAL_COLOR,
    STOPPER_COLOR,
    STOPPER_MARK_COLOR,
    STOPPER_MARK_R,
    STOPPER_R,
    STOPPER_X,
    STOPPER_Y,
    SPECIAL_STAR_R,
    W,
    STAGE_COUNT,
} from '../params';
import { bindPauseTriggers, createPauseOverlay, type PauseState } from 'pause';
import { InputRouter, type PointerState } from '../logic/input';
import { applyPause, createPause, type PauseGate } from '../logic/pause';
import { ballText, chargeColor, scoreText, stageText } from '../logic/hud';
import { ballAt, ballCount, blockRect, flipperTip, WALLS } from '../logic/physics';
import { READY_BALL_X, READY_BALL_Y, readyGuide } from '../logic/guide';
import { GameSession, type FrameInput, type ResultData } from '../logic/session';
import { progressStore, saveReachedStage } from '../logic/progress';
import { GameEffects } from './effects';
import { addHand } from 'gesture-guide';
import { addLabel, BG_COLOR, DEPTH, drawPlayIcon, fadeInScene, RotateGuard, UI_FONT } from './ui';
import { resolveStage } from 'dev-stage';

const WALL_COLOR = 0x5566aa;
/** The dark colour of the star on a special block, and the inner radius of its points relative to the outer. */
const STAR_COLOR = 0x0b3a52;
const STAR_INNER_RATIO = 0.45;
const FLIPPER_COLOR = 0xffd84d;
/** Block colour per row (the rows of a stage cycle through these). */
const ROW_COLORS = [0xff5d5d, 0xffa24d, 0xffe14d, 0x7be26b, 0x4dc6ff, 0xa78bff];
/** Keys the page must not scroll or navigate on while playing. */
const CAPTURED_KEYS = 'LEFT,RIGHT,DOWN,SPACE,FORWARD_SLASH';
/** Pointers the Game needs (the mouse plus two more fingers); Phaser keeps them for the whole page. */
const POINTERS_NEEDED = 3;
/** The "reaches the table" mark on the plunger bar: a full-lane-width white line. */
const MARK_WIDTH = W - LANE_X; // the full width of the lane
const MARK_THICKNESS = 2;
const MARK_ALPHA = 0.8;

export class Game extends Scene {
    protected session!: GameSession;
    private router!: InputRouter;
    private effects!: GameEffects;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private pause!: PauseState;
    /** The veil and texts shown over the table while auto-paused. */
    private pauseLayer!: GameObjects.Container;
    /** KeyboardEvent.code of the keys held down; auto-repeat is ignored, so a key held over from the previous Scene stays out. */
    private readonly keys = new Set<string>();
    private readonly pointerStates: PointerState[] = [];

    private blocksGfx!: GameObjects.Graphics;
    private flippersGfx!: GameObjects.Graphics;
    /** One circle per ball that can be on the table (made once, shown for the balls there are). */
    private readonly ballShapes: GameObjects.Arc[] = [];
    private chargeBar!: GameObjects.Rectangle;
    private chargeMark!: GameObjects.Rectangle;
    private scoreLabel!: GameObjects.Text;
    private ballLabel!: GameObjects.Text;
    private stageLabel!: GameObjects.Text;
    /** The first-operation guide while the ball waits in the lane: a pulsing ring and a pointing finger. */
    private guideRing!: GameObjects.Graphics;
    private guideFinger!: GameObjects.Container;
    /** Seconds of play, used for the guide pulse. */
    private guideMs = 0;
    private message!: GameObjects.Text;
    private drawnBlocksVersion = -1;
    private drawnStage = 0;
    private lastScore = 0;

    /** `key` lets the Title's demo scene (a subclass) register under its own name. */
    constructor(key = 'Game') {
        super(key);
    }

    create(data?: { stage?: number }) {
        this.session = new GameSession(data?.stage);
        this.router = new InputRouter();
        this.pause = createPause();
        this.keys.clear();
        this.drawnBlocksVersion = -1;
        this.drawnStage = 0;
        this.lastScore = 0;
        this.guideMs = 0;

        this.cameras.main.setBackgroundColor(BG_COLOR);
        this.beginScene();
        this.buildTable();
        this.effects = new GameEffects(this);
        this.createMessage();
        this.createHud();
        this.setupControls();

        this.setupPause();
        this.createGuard();
        this.exit = new SceneExit(this);
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle. The demo (key 'Demo') exposes a
            // read-only snapshot under its own name, so it never replaces the Title's or the game's `__qa`.
            const isDemo = this.sys.settings.key === 'Demo';
            const key = isDemo ? '__qaDemo' : '__qa';
            Object.defineProperty(window, key, {
                configurable: true,
                get: () => {
                    const s = this.session;
                    const snapshot = {
                        scene: isDemo ? 'Demo' : 'Game',
                        phase: s.phase,
                        stage: s.stage,
                        lives: s.lives,
                        score: s.score,
                        ready: s.ready,
                        charge: s.charge,
                        stopperTimer: s.stopperTimer,
                        stopper: s.world.stopper === true,
                        ball: { ...s.world.ball },
                        balls: ballCount(s.world),
                        blocksLeft: s.world.blocks.filter((b) => b.alive).length,
                        blocksVersion: s.blocksVersion,
                        ...this.qaExtra(),
                    };
                    if (isDemo) return snapshot;
                    return {
                        ...snapshot,
                        // Drops every ball out of the table (loses one life on the next frame).
                        dropBall: () => {
                            for (let i = 0; i < ballCount(s.world); i++) ballAt(s.world, i).y = H + 100;
                        },
                        // Puts the first ball at (x, y) moving (vx, vy) with the given chain (to reach a chain popup quickly).
                        setBall: (x: number, y: number, vx: number, vy: number, chain: number) =>
                            Object.assign(s.world.ball, { x, y, vx, vy, chain }),
                        gotoStage: (n: unknown) => {
                            const stage = resolveStage(n, STAGE_COUNT);
                            if (stage !== null) this.scene.restart({ stage });
                        },
                        // Breaks every block but the first `keep` (reaches a stage clear without minutes of play).
                        breakBlocks: (keep: number) => {
                            s.world.blocks.forEach((b, i) => (b.alive = i < keep));
                            s.blocksVersion += 1;
                        },
                    };
                },
            });
            this.events.once('shutdown', () => Reflect.deleteProperty(window, key));
        }
    }

    // --- hooks the Title's demo (a subclass) replaces; the game itself keeps these as they are ---

    /** A new Scene fades in from black; the demo does not (the Title in front fades in over it). */
    protected beginScene(): void {
        fadeInScene(this);
    }

    /** Keyboard, pointers and their cleanup; the demo listens to nothing. */
    protected setupControls(): void {
        this.registerInput();
    }

    /** The pause layer and its triggers; the demo does not pause. */
    protected setupPause(): void {
        this.buildPauseLayer();
        this.registerPause();
    }

    /** The "rotate to portrait" notice; the demo leaves it to the Title in front of it. */
    protected createGuard(): void {
        this.guard = new RotateGuard(this);
    }

    /** Extra fields of the dev-only QA snapshot (`window.__qa` / `__qaDemo`); the demo adds its fingers. */
    protected qaExtra(): Record<string, unknown> {
        return {};
    }

    /** The HUD (score, balls, stage and the first-operation guide); the demo draws none of it. */
    protected createHud(): void {
        const style = { fontFamily: UI_FONT, fontSize: `${HUD_FONT_SIZE}px`, color: '#ffffff' };
        // SCORE grows around its left-middle; the BALL label is fixed at the left edge it has with LIVES dots.
        this.scoreLabel = this.add
            .text(HUD_X, HUD_Y + HUD_ROW_H / 2, '', style)
            .setOrigin(0, 0.5)
            .setDepth(DEPTH.hud);
        this.ballLabel = this.add.text(0, HUD_Y, ballText(LIVES), style).setDepth(DEPTH.hud);
        this.ballLabel.setX(DEFLECTOR_X - 4 - this.ballLabel.width);
        this.stageLabel = this.add.text(HUD_X, HUD_Y + HUD_ROW_H, '', style).setDepth(DEPTH.hud);
        // The first-operation guide: a pulsing ring around the lane ball and a finger pointing down at it.
        this.guideRing = this.add.graphics().setDepth(DEPTH.hint).setVisible(false);
        // Pointing down (the hand is above the fingertip), so the fingertip touches the ball's centre.
        this.guideFinger = addHand(this, GUIDE_FINGER_R, { angle: Math.PI })
            .setDepth(DEPTH.hint)
            .setVisible(false);
    }

    /** The centre message ("STAGE n CLEAR" / "ALL CLEAR"); both the game and the demo show it. */
    private createMessage(): void {
        this.message = addLabel(this, W / 2, H / 2, '', CLEAR_FONT_SIZE)
            .setStroke('#000000', 5)
            .setDepth(DEPTH.center);
    }

    /** The input of this frame and the time it advances; null when the game stands still. */
    protected frameInput(deltaMs: number): { input: FrameInput; dt: number } | null {
        this.collectPointers();
        // Before the router, so the fingers the pause ignores are already out of this frame's routing.
        const gate = applyPause(
            this.pause,
            this.router,
            this.session,
            this.pointerStates.map((p) => p.id),
            deltaMs,
        );
        const routed = this.router.route({ pointers: this.pointerStates, keys: this.keys, ready: this.session.ready });
        this.syncPause(gate);
        if (gate.paused) return null; // time stands still; the last frame stays under the veil
        // The "rotate" notice covers the screen: nothing moves, and a charge in progress is dropped. The router
        // still runs, so a finger lifted and pressed again under the notice counts as a fresh press afterwards.
        if (this.guard.active) {
            this.session.cancelCharge();
            return null;
        }
        return { input: routed, dt: gate.dt };
    }

    /** The session ended: show the result. The demo stays on its last picture instead. */
    protected onResult(result: ResultData): void {
        this.exit.to('Result', result);
    }

    /** A stage was cleared: save the next stage (the demo overrides this to save nothing). */
    protected onStageCleared(stage: number): void {
        saveReachedStage(progressStore, stage);
    }

    update(_time: number, deltaMs: number) {
        const frame = this.frameInput(deltaMs);
        if (frame === null) return;
        this.guideMs += frame.dt;
        const ev = this.session.frame(frame.input, frame.dt * 1000);
        if (ev.stageCleared) this.onStageCleared(this.session.stage);
        this.playEffects(ev, frame.dt);
        this.render();
        if (ev.result) this.onResult(ev.result);
    }

    /** Turn what happened this frame into effects (they hang off the frame's result, never the rules). */
    private playEffects(ev: ReturnType<GameSession['frame']>, dt: number) {
        const s = this.session;
        // Time first, so a trigger in this frame starts at t = 0 and the next frame advances it.
        this.effects.tick(dt);
        for (let i = 0; i < ev.brokenBlocks.length; i++) {
            this.effects.blockBroken(s.world.blocks[ev.brokenBlocks[i]], ev.blockChain[i]);
        }
        for (const index of ev.hitBumpers) this.effects.bumperHit(index);
        for (const index of ev.hitSlings) this.effects.slingHit(index);
        if (ev.ballsLost > 0) this.effects.ballLost();
        if (s.score > this.lastScore) this.effects.scoreGained();
        this.lastScore = s.score;
        if (s.phase === 'playing') this.effects.recordTrail(s.world);
    }

    /** Walls (drawn once) and the layers redrawn only when they change. */
    private buildTable() {
        const walls = this.add.graphics().setDepth(DEPTH.walls);
        walls.lineStyle(2, WALL_COLOR, 1);
        for (const [ax, ay, bx, by] of WALLS) walls.lineBetween(ax, ay, bx, by);
        this.blocksGfx = this.add.graphics().setDepth(DEPTH.blocks);
        this.flippersGfx = this.add.graphics().setDepth(DEPTH.flippers);
        this.ballShapes.length = 0;
        for (let i = 0; i < MULTI_BALL_MAX; i++) {
            this.ballShapes.push(this.add.circle(0, 0, BALL_R, 0xffffff).setDepth(DEPTH.ball).setVisible(i === 0));
        }
        // The plunger bar sits behind the ball, centred in the lane; a line marks the charge that reaches the table.
        this.chargeBar = this.add
            .rectangle(LANE_BALL_X, LANE_FLOOR_Y, CHARGE_BAR_W, 0, chargeColor(0))
            .setOrigin(0.5, 1)
            .setDepth(DEPTH.hint)
            .setVisible(false);
        this.chargeMark = this.add
            .rectangle(
                (LANE_X + W) / 2,
                LANE_FLOOR_Y - CHARGE_BAR_MAX * CHARGE_MARK,
                MARK_WIDTH,
                MARK_THICKNESS,
                0xffffff,
                MARK_ALPHA,
            )
            .setDepth(DEPTH.hint)
            .setVisible(false);
    }

    /** Key tracking, the fingers already down, and their removal on shutdown. */
    private registerInput() {
        const kb = this.input.keyboard;
        const pointers = this.input.manager.pointers;
        // Pointers outlive Scenes: add only what is missing, or each retry would add more.
        const missing = POINTERS_NEEDED - this.input.manager.pointersTotal;
        if (missing > 0) this.input.addPointer(missing);
        // Fingers down since before this Scene (the START tap's, a flipper's) stay ignored until released.
        this.router.startBlock(pointers.filter((p) => p.isDown).map((p) => p.id));
        if (kb) {
            const down = (e: KeyboardEvent) => {
                // The pause decides: a key that resumes, or auto-repeat, never counts as a press.
                if (this.pause.acceptKeyDown(e.keyCode, e.repeat)) this.keys.add(e.code);
            };
            const up = (e: KeyboardEvent) => this.keys.delete(e.code);
            kb.on('keydown', down);
            kb.on('keyup', up);
            kb.addCapture(CAPTURED_KEYS);
            this.events.once('shutdown', () => {
                kb.off('keydown', down);
                kb.off('keyup', up);
                kb.removeCapture(CAPTURED_KEYS);
            });
        }
        // Keys can't report their release while the window is unfocused.
        const release = () => this.keys.clear();
        this.game.events.on(Core.Events.BLUR, release);
        this.events.once('shutdown', () => this.game.events.off(Core.Events.BLUR, release));
    }

    /** Auto-pause: the page going hidden or the window losing focus pauses; a tap resumes (docs/spec/pause.md). */
    private registerPause() {
        bindPauseTriggers(this, this.pause);
        const tap = () => void this.pause.acceptPointerDown();
        this.input.on('pointerdown', tap);
        this.events.once('shutdown', () => this.input.off('pointerdown', tap));
    }

    private buildPauseLayer() {
        const text = (y: number, content: string, size: number, color = '#ffffff') => ({
            x: FIELD_W / 2,
            y,
            text: content,
            style: { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width: W,
            height: H,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: DEPTH.pause,
            title: text(PAUSE_TITLE_Y, 'PAUSED', PAUSE_TITLE_FONT_SIZE),
            // The resume hint is the play icon below (no text); the shared overlay still takes a hint slot.
            hint: text(PAUSE_HINT_Y, '', 1, '#aaaaaa'),
        });
        const play = this.add.graphics();
        drawPlayIcon(play, FIELD_W / 2, PAUSE_HINT_Y, PAUSE_ICON_RADIUS);
        this.pauseLayer.add(play);
    }

    /** Shows the veil while paused (and hides the centre message under it); drops the input in flight at the start. */
    private syncPause(gate: PauseGate) {
        this.pauseLayer.setVisible(gate.paused);
        this.message.setVisible(!gate.paused);
        if (!gate.started) return;
        this.keys.clear();
        // The plunger bar was drawn for a charge that is now dropped.
        this.chargeBar.setVisible(false);
        this.chargeMark.setVisible(false);
        // A shake running at the stop would leave the veil on a shifted view.
        this.cameras.main.shakeEffect.reset();
    }

    private collectPointers() {
        this.pointerStates.length = 0;
        for (const p of this.input.manager.pointers) {
            if (p.isDown) this.pointerStates.push({ id: p.id, x: p.x });
        }
    }

    private render() {
        const s = this.session;
        const world = s.world;
        if (this.drawnStage !== s.stage) {
            this.drawnStage = s.stage;
            this.effects.setBumpers(world.bumpers);
            this.effects.setSlings(world.slings);
        }
        if (this.drawnBlocksVersion !== s.blocksVersion) {
            this.drawnBlocksVersion = s.blocksVersion;
            this.drawBlocks();
        }
        const balls = ballCount(world);
        for (let i = 0; i < this.ballShapes.length; i++) {
            const shape = this.ballShapes[i];
            shape.setVisible(i < balls);
            if (i < balls) {
                const ball = ballAt(world, i);
                shape.setPosition(ball.x, ball.y);
            }
        }
        this.effects.drawTrail();

        const g = this.flippersGfx;
        g.clear();
        g.lineStyle(FLIPPER_R * 2, FLIPPER_COLOR, 1);
        g.fillStyle(FLIPPER_COLOR, 1);
        for (const f of world.flippers) {
            const [tx, ty] = flipperTip(f);
            g.lineBetween(f.px, f.py, tx, ty);
            g.fillCircle(f.px, f.py, FLIPPER_R);
            g.fillCircle(tx, ty, FLIPPER_R);
        }
        if (world.stopper) {
            g.fillStyle(STOPPER_COLOR, 1);
            g.fillCircle(STOPPER_X, STOPPER_Y, STOPPER_R);
        }

        // The bar and its mark are touched only while charging, and once more to hide them.
        const charging = s.charge > 0;
        if (charging) {
            this.chargeBar.setSize(CHARGE_BAR_W, CHARGE_BAR_MAX * s.charge).setFillStyle(chargeColor(s.charge));
        }
        if (charging !== this.chargeBar.visible) {
            this.chargeBar.setVisible(charging);
            this.chargeMark.setVisible(charging);
        }
        this.drawHud();
        this.updateMessage(s.message ?? '');
    }

    /** Redraws the HUD from the session; the demo draws no HUD. */
    protected drawHud(): void {
        const s = this.session;
        this.drawGuide(readyGuide(s.phase, s.ready, s.world.stopper === true, this.guideMs));
        this.setText(this.scoreLabel, scoreText(s.score));
        this.scoreLabel.setScale(this.effects.scoreScale);
        this.setText(this.ballLabel, ballText(s.lives, this.effects.ghost));
        this.setText(this.stageLabel, stageText(s.stage));
    }

    /** The first-operation guide: a pulsing ring around the ready ball and a finger pressing down on it. */
    private drawGuide(guide: ReturnType<typeof readyGuide>): void {
        this.guideRing.setVisible(guide.visible);
        this.guideFinger.setVisible(guide.visible).setAlpha(guide.alpha);
        if (!guide.visible) return;
        this.guideFinger.setPosition(READY_BALL_X, guide.fingerY);
        this.guideRing.clear();
        this.guideRing.lineStyle(2, 0xffffff, guide.alpha);
        this.guideRing.strokeCircle(READY_BALL_X, READY_BALL_Y, guide.ringRadius);
    }

    /** The centre message; a new one shrinks in from CLEAR_POP_FROM times its size while fading in. */
    private updateMessage(text: string) {
        if (this.message.text === text) return;
        this.message.setText(text);
        this.tweens.killTweensOf(this.message);
        if (text === '') {
            this.message.setScale(1).setAlpha(1);
            return;
        }
        // Start state first, so the text is never drawn once at full size and opacity before the tween begins.
        this.message.setScale(CLEAR_POP_FROM).setAlpha(0);
        this.tweens.add({
            targets: this.message,
            scale: { from: CLEAR_POP_FROM, to: 1 },
            alpha: { from: 0, to: 1 },
            duration: CLEAR_POP_DURATION * 1000,
            ease: 'Linear',
        });
    }

    /** The blocks still alive, redrawn when a block breaks, a hard block takes a hit, or a stage starts. */
    private drawBlocks() {
        const b = this.blocksGfx;
        b.clear();
        for (const block of this.session.world.blocks) {
            if (!block.alive) continue;
            const r = blockRect(block);
            let color = ROW_COLORS[block.row % ROW_COLORS.length];
            if (block.special) color = SPECIAL_COLOR;
            else if (block.stopper) color = STOPPER_COLOR;
            else if (block.hard) {
                color = (block.hitsLeft ?? 1) < HARD_BLOCK_HITS ? HARD_DAMAGED_COLOR : HARD_COLOR;
            }
            b.fillStyle(color, 1);
            b.fillRect(r.x, r.y, r.w, r.h);
            if (block.special) this.drawStar(r.x + r.w / 2, r.y + r.h / 2);
            else if (block.stopper) this.drawStopperMark(r.x + r.w / 2, r.y + r.h / 2);
        }
    }

    /** The "●" mark of a stopper block: a dark dot. */
    private drawStopperMark(cx: number, cy: number) {
        this.blocksGfx.fillStyle(STOPPER_MARK_COLOR, 1);
        this.blocksGfx.fillCircle(cx, cy, STOPPER_MARK_R);
    }

    /** The "★" mark of a special block: a five-pointed star of outer radius SPECIAL_STAR_R, in a dark colour. */
    private drawStar(cx: number, cy: number) {
        const g = this.blocksGfx;
        g.fillStyle(STAR_COLOR, 1);
        g.beginPath();
        for (let k = 0; k < 10; k++) {
            const r = k % 2 === 0 ? SPECIAL_STAR_R : SPECIAL_STAR_R * STAR_INNER_RATIO;
            const a = -Math.PI / 2 + (k * Math.PI) / 5;
            const x = cx + Math.cos(a) * r;
            const y = cy + Math.sin(a) * r;
            if (k === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
        }
        g.closePath();
        g.fillPath();
    }

    /** setText only when the text changed (a Text re-renders its texture on every call). */
    private setText(label: GameObjects.Text, text: string) {
        if (label.text !== text) label.setText(text);
    }
}
