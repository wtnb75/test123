import { Math as PhaserMath, Scene } from 'phaser';
import type { GameObjects } from 'phaser';
import { bindPauseTriggers, createPauseOverlay, type PauseState } from 'pause';
import { createGestureGuideView, type GestureGuide, type GestureGuideView } from 'gesture-guide';
import { loadBest, settle } from '../logic/best';
import { isStanding, type Block } from '../logic/blocks';
import { Controls, isControlKey, isForPage, releaseWasLost } from '../logic/controls';
import { resultVisible, SHARD_EMITTER, takeBroken } from '../logic/effects';
import { createGuide, GUIDE } from '../logic/guide';
import {
    clampCenter,
    HUD,
    inBox,
    MAIN_FONT,
    PAUSE_LAYOUT,
    RESULT_ICON_SIZE,
    RESULT_LAYOUT,
    RESULT_PANEL,
    RESULT_TITLE_BUTTON,
    STAGE_BANNER_Y,
    SUB_FONT,
} from '../logic/layout';
import { createPause } from '../logic/pause';
import { keyAction, pressAction } from '../logic/result';
import { blocksTop, stagePaddleColor, STAGE_COUNT } from '../logic/stages';
import { createState, type State } from '../logic/state';
import { score, step } from '../logic/step';
import {
    PAUSE_TITLE,
    POPUP_COLORS,
    RESULT_MARKER_COLORS,
    RESULT_NEW_BEST,
    bestText,
    popupText,
    resultView,
    scoreText,
    stageBannerText,
    stageText,
} from '../logic/wordless';
import {
    BALL_RADIUS,
    BLOCK_BOTTOM,
    BLOCK_H,
    BLOCK_W,
    FIXED_STEP,
    GUIDE_Y,
    MISS_SHAKE_INTENSITY,
    MISS_SHAKE_MS,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
    PADDLE_Y,
    PLAYER_H,
    PLAYER_W,
    POPUP_MS,
    POPUP_OFFSET,
    POPUP_RISE,
    POPUP_STACK,
    SCREEN_WIDTH,
    SHAKE_MARGIN,
    SHARD_COUNT,
    SHARD_SIZE,
    STAGE_BANNER_MS,
    STOMP_RING_MS,
    STOMP_RING_RADIUS,
    STOMP_RING_START_RADIUS,
    STOMP_SHAKE_INTENSITY,
    STOMP_SHAKE_MS,
} from '../params';
import { drawResultMarker, drawResumeBadge } from './icons';
import { addLabel, addLeftLabel, applyScreenSize, listen } from './ui';

const ROW_COLORS = [0xe57373, 0xffb74d, 0xfff176, 0x81c784, 0x4fc3f7, 0x7986cb, 0xba68c8, 0x90a4ae, 0xf48fb1, 0x80cbc4];
const HARD_FILL = 0x455a64;
const HARD_EDGE = 0xcfd8dc;
const EXPLOSIVE_FILL = 0xff6d00;
/** Fragment frames after the row colours: hard (and cracked) blocks, then explosive blocks. */
const HARD_FRAME = ROW_COLORS.length;
const EXPLOSIVE_FRAME = ROW_COLORS.length + 1;
const SHARD_COLORS = [...ROW_COLORS, HARD_FILL, EXPLOSIVE_FILL];
const shardFrame = (row: number, block: Block): number =>
    block === 'normal' ? row : block === 'explosive' ? EXPLOSIVE_FRAME : HARD_FRAME;
const PAUSE_DIM_ALPHA = 0.6;
/** Over the board, popups and the result panel. */
const PAUSE_DEPTH = 10;
const PAUSE_ICON_COLOR = 0xffffff;

export class Game extends Scene {
    private state!: State;
    private readonly controls = new Controls();
    private board!: GameObjects.Graphics;
    private scoreText!: GameObjects.Text;
    private bestText!: GameObjects.Text;
    private stageText!: GameObjects.Text;
    private stageBanner!: GameObjects.Text;
    private ring!: GameObjects.Arc;
    private shards!: GameObjects.Particles.ParticleEmitter;
    /** The blocks as last shown, to notice the ones that break. */
    private seen: Block[][] = [];
    private readonly popups = new Set<GameObjects.Text>();
    private readonly resultObjects: (GameObjects.Text | GameObjects.Rectangle | GameObjects.Graphics)[] = [];
    private pending = 0;
    /** Popups shown in the current frame, to stack them. */
    private popupsThisFrame = 0;
    /** Seconds since the run ended. */
    private resultAge = 0;
    /** The finger that went down on the title button. */
    private titlePointer: number | null = null;
    /** Auto-pause (docs/spec/pause.md), its veil, and whether the effects are currently held. */
    private pause!: PauseState;
    private pauseLayer!: GameObjects.Container;
    private effectsHeld = false;
    /** The first-operation guide at the start of stage 1, and its drawing. */
    private guide!: GestureGuide;
    private guideView!: GestureGuideView;

    constructor() {
        super('Game');
    }

    create() {
        applyScreenSize(this);
        this.popups.clear();
        this.resultObjects.length = 0;
        this.board = this.add.graphics();
        this.scoreText = addLeftLabel(this, HUD.margin, HUD.scoreY, '', MAIN_FONT);
        this.stageText = addLabel(this, SCREEN_WIDTH - HUD.margin, HUD.stageY, '', SUB_FONT, '#cccccc').setOrigin(1, 0.5);
        this.bestText = addLeftLabel(this, HUD.margin, HUD.bestY, '', MAIN_FONT);
        this.stageBanner = addLabel(this, SCREEN_WIDTH / 2, STAGE_BANNER_Y, '', MAIN_FONT, '#ffeb3b')
            .setDepth(1)
            .setVisible(false);
        this.guideView = createGestureGuideView(this, GUIDE, { depth: 1 });
        this.createEffects();
        this.createPauseLayer();
        this.listenToInput();
        this.restart();
        if (import.meta.env.DEV) {
            // QA only: read-only view of the play (docs/spec.md technical requirements).
            const paused = () => this.pause.isPaused;
            const state = () => this.state;
            const guide = () => this.guide.visible && this.state.stage === 1 && this.state.result === null && !this.pause.isPaused;
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => ({ scene: 'Game', paused: paused(), state: state(), guide: guide() }),
            });
        }
    }

    update(_time: number, delta: number) {
        this.popupsThisFrame = 0;
        const dt = this.pause.frame(delta);
        this.syncPause();
        if (this.pause.isPaused) return; // the last frame stays on screen under the veil
        this.pending += dt;
        while (this.pending >= FIXED_STEP) {
            this.pending -= FIXED_STEP;
            if (this.state.result) this.resultAge += FIXED_STEP;
            else this.simulate();
        }
        this.updateGuide(dt);
        if (resultVisible(this.state.result, this.resultAge)) this.revealResult();
        this.draw();
    }

    private createPauseLayer() {
        // One per Scene start: a retry keeps it, so the triggers stay bound to the state in use.
        this.pause = createPause(() => Boolean(this.state?.result));
        this.effectsHeld = false;
        bindPauseTriggers(this, this.pause);
        const height = this.scale.height;
        const textStyle = { fontFamily: 'sans-serif', fontSize: `${PAUSE_LAYOUT.titleSize}px`, color: '#ffffff' };
        this.pauseLayer = createPauseOverlay(this, {
            width: SCREEN_WIDTH,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_DEPTH,
            title: { x: SCREEN_WIDTH / 2, y: height / 2 + PAUSE_LAYOUT.titleOffset, text: PAUSE_TITLE, style: textStyle },
            // The resume hint is the play badge below (no text); the shared overlay still takes a hint slot.
            hint: {
                x: SCREEN_WIDTH / 2,
                y: height / 2 + PAUSE_LAYOUT.iconOffset,
                text: '',
                style: { fontFamily: 'sans-serif', fontSize: '1px', color: '#ffffff' },
            },
        });
        const badge = drawResumeBadge(this, PAUSE_LAYOUT.iconSize, PAUSE_ICON_COLOR);
        badge.setPosition(SCREEN_WIDTH / 2, height / 2 + PAUSE_LAYOUT.iconOffset);
        this.pauseLayer.add(badge);
    }

    /** Holds or releases the effects and drops the held input as the pause begins or ends. */
    private syncPause() {
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        if (paused === this.effectsHeld) return;
        this.effectsHeld = paused;
        for (const tween of this.tweens.getTweens()) {
            if (paused) tween.pause();
            else tween.resume();
        }
        if (!paused) {
            this.shards.resume();
            return;
        }
        this.shards.pause();
        this.cameras.main.shakeEffect.reset();
        this.controls.reset();
    }

    /** The first-operation guide of a stage 1 play: shown until the player acts or its time runs out. */
    private updateGuide(dt: number) {
        if (this.state.stage !== 1 || this.state.result !== null) {
            this.guideView.clear();
            return;
        }
        this.guide.advance(dt * 1000, true);
        this.guideView.draw(this.guide, SCREEN_WIDTH / 2, GUIDE_Y);
    }

    private createEffects() {
        if (!this.textures.exists('shard')) {
            // One frame per block colour: particle tints are ignored by the Canvas renderer.
            const squares = this.make.graphics({}, false);
            SHARD_COLORS.forEach((color, frame) =>
                squares.fillStyle(color).fillRect(frame * SHARD_SIZE, 0, SHARD_SIZE, SHARD_SIZE),
            );
            squares.generateTexture('shard', SHARD_COLORS.length * SHARD_SIZE, SHARD_SIZE);
            squares.destroy();
            const texture = this.textures.get('shard');
            SHARD_COLORS.forEach((_, frame) => texture.add(frame, 0, frame * SHARD_SIZE, 0, SHARD_SIZE, SHARD_SIZE));
        }
        this.shards = this.add
            .particles(0, 0, 'shard', { ...SHARD_EMITTER })
            .setDepth(0.5);
        this.ring = this.add.circle(0, 0, STOMP_RING_START_RADIUS).setStrokeStyle(3, 0xffffff).setDepth(0.5).setVisible(false);
    }

    private stompEffect() {
        const { x, y } = this.state.player;
        this.tweens.killTweensOf(this.ring);
        this.ring.setPosition(x, y + PLAYER_H / 2).setScale(1).setAlpha(1).setVisible(true);
        this.tweens.add({
            targets: this.ring,
            scale: STOMP_RING_RADIUS / STOMP_RING_START_RADIUS,
            alpha: 0,
            duration: STOMP_RING_MS,
            onComplete: () => this.ring.setVisible(false),
        });
        this.shake(STOMP_SHAKE_MS, STOMP_SHAKE_INTENSITY);
    }

    /** Restarts the camera shake; the intensity is a share of the screen width on both axes. */
    private shake(ms: number, intensity: number) {
        const camera = this.cameras.main;
        camera.shake(ms, new PhaserMath.Vector2(intensity, (intensity * camera.width) / camera.height), true);
    }

    private readonly burst = (row: number, col: number, block: Block) => {
        this.shards.setEmitterFrame(shardFrame(row, block));
        const top = blocksTop(this.state.blocks);
        this.shards.explode(SHARD_COUNT, (col + 0.5) * BLOCK_W, top + (row + 0.5) * BLOCK_H);
    };

    private revealResult() {
        for (const object of this.resultObjects) object.setVisible(true);
    }

    private showStageBanner() {
        this.tweens.killTweensOf(this.stageBanner);
        this.stageBanner.setText(stageBannerText(this.state.stage, STAGE_COUNT)).setAlpha(1).setVisible(true);
        this.tweens.add({
            targets: this.stageBanner,
            alpha: 0,
            duration: STAGE_BANNER_MS,
            onComplete: () => this.stageBanner.setVisible(false),
        });
    }

    private simulate() {
        const stage = this.state.stage;
        const events = step(this.state, this.controls.read(), FIXED_STEP, Math.random);
        this.controls.tick(FIXED_STEP);
        for (const event of events) {
            if (event === 'jump') this.controls.consumeJump();
            if (event === 'stomp' || event === 'stepOver') {
                this.showPopup(popupText(event), POPUP_COLORS[event], this.popupsThisFrame++);
            }
        }
        if (events.includes('stomp')) this.stompEffect();
        if (this.state.stage !== stage) {
            this.seen = this.state.blocks.map((line) => [...line]);
            this.showStageBanner();
        }
        takeBroken(this.seen, this.state.blocks, this.burst);
        if (this.state.result === 'hit') this.shake(MISS_SHAKE_MS, MISS_SHAKE_INTENSITY);
        if (this.state.result) this.showResult();
    }

    private listenToInput() {
        // Window listeners, so that fingers work on the letterbox too.
        const { style } = document.body;
        // iOS Safari only knows the prefixed selection and callout properties.
        const names = ['touch-action', 'user-select', '-webkit-user-select', '-webkit-touch-callout'];
        // Read everything first: some browsers treat the prefixed name as an alias of the plain one.
        const previous = names.map((name) => style.getPropertyValue(name));
        for (const name of names) style.setProperty(name, 'none');
        this.events.once('shutdown', () => names.forEach((name, i) => style.setProperty(name, previous[i])));
        const x = (event: PointerEvent) => this.scale.transformX(event.pageX);
        const y = (event: PointerEvent) => this.scale.transformY(event.pageY);
        listen(this, 'pointerdown', (event) => {
            // A right or middle click opens menus that swallow the release.
            if (event.button === 0) this.onPointerDown(event.pointerId, x(event), y(event), event.timeStamp);
        });
        listen(this, 'pointermove', (event) => {
            if (releaseWasLost(event)) this.controls.pointerCancel(event.pointerId);
            else this.controls.pointerMove(event.pointerId, x(event), y(event));
        });
        listen(this, 'pointerup', (event) => this.onPointerUp(event, x(event), y(event)));
        listen(this, 'pointercancel', (event) => this.controls.pointerCancel(event.pointerId));
        listen(this, 'keydown', (event) => this.onKeyDown(event));
        listen(this, 'keyup', (event) => {
            if (event.key === 'Meta') this.controls.releaseKeys();
            else if (isControlKey(event.code)) this.controls.keyUp(event.code);
        });
        // A menu would swallow the release of a held key or finger.
        listen(this, 'contextmenu', (event) => event.preventDefault());
        listen(this, 'blur', () => this.controls.reset());
        const onHidden = () => this.controls.reset();
        document.addEventListener('visibilitychange', onHidden);
        this.events.once('shutdown', () => document.removeEventListener('visibilitychange', onHidden));
    }

    private onPointerDown(id: number, x: number, y: number, now: number) {
        // The resume tap does nothing else.
        if (!this.pause.acceptPointerDown()) return;
        if (!this.state.result) {
            this.guide.act();
            this.controls.pointerDown(id, x, y, now);
            return;
        }
        const action = pressAction(this.resultAge, x, y);
        if (action === 'title') this.titlePointer = id;
        else if (action === 'retry') this.restart();
    }

    private onPointerUp(event: PointerEvent, x: number, y: number) {
        const pressedTitle = this.titlePointer === event.pointerId;
        if (pressedTitle) this.titlePointer = null;
        if (pressedTitle && event.button === 0 && inBox(x, y, RESULT_TITLE_BUTTON)) this.scene.start('Title');
        this.controls.pointerUp(event.pointerId, event.timeStamp);
    }

    private onKeyDown(event: KeyboardEvent) {
        if (isForPage(event)) return;
        const control = isControlKey(event.code);
        if (control || event.code === 'Enter') event.preventDefault();
        // While paused the pause takes the key: a fresh Space or Enter only resumes. A move key newly pressed
        // meanwhile is still remembered, so holding it through the resume moves the player; that new press
        // also dismisses the first-operation guide, like any other move key press.
        if (!this.pause.acceptKeyDown(event.keyCode, event.repeat)) {
            if (!event.repeat && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
                this.guide.act();
                this.controls.keyDown(event.code);
            }
            return;
        }
        // A repeat is a key that was already held, possibly since an earlier screen.
        if (event.repeat) return;
        if (!this.state.result) {
            if (isControlKey(event.code)) {
                this.guide.act();
                this.controls.keyDown(event.code);
            }
            return;
        }
        const action = keyAction(this.resultAge, event.code);
        if (action === 'title') this.scene.start('Title');
        else if (action === 'retry') this.restart();
    }

    private restart() {
        this.state = createState();
        this.seen = this.state.blocks.map((line) => [...line]);
        // killAll leaves dead particles where they were, and a reused one would start offset.
        this.shards.forEachAlive((particle) => particle.setPosition(), this);
        this.shards.killAll();
        this.tweens.killTweensOf(this.ring);
        this.ring.setVisible(false);
        this.tweens.killTweensOf(this.stageBanner);
        this.stageBanner.setVisible(false);
        this.cameras.main.shakeEffect.reset();
        this.controls.reset();
        this.pending = 0;
        this.resultAge = 0;
        this.titlePointer = null;
        this.guide = createGuide();
        this.guideView.clear();
        for (const popup of this.popups) {
            this.tweens.killTweensOf(popup);
            popup.destroy();
        }
        this.popups.clear();
        for (const object of this.resultObjects) object.destroy();
        this.resultObjects.length = 0;
        const best = loadBest();
        this.bestText.setText(bestText(best));
    }

    private showPopup(label: string, color: string, index: number) {
        const { x, y } = this.state.player;
        const text = addLabel(this, x, y - POPUP_OFFSET - index * POPUP_STACK, label, SUB_FONT, color).setDepth(1);
        text.x = clampCenter(x, text.width);
        this.popups.add(text);
        this.tweens.add({
            targets: text,
            y: text.y - POPUP_RISE,
            alpha: 0,
            duration: POPUP_MS,
            onComplete: () => {
                this.popups.delete(text);
                text.destroy();
            },
        });
    }

    private showResult() {
        this.resultAge = 0;
        this.controls.reset();
        this.guideView.clear();
        const { points, isNew } = settle(this.state);
        const view = resultView(this.state.result === 'clear', points, isNew);
        if (isNew) this.bestText.setText(bestText(points.total));
        const cx = SCREEN_WIDTH / 2;
        const panel = RESULT_PANEL;
        const layout = RESULT_LAYOUT;
        const button = RESULT_TITLE_BUTTON;
        const panelRect = this.add.rectangle(cx, panel.y, panel.w, panel.h, 0x000000, 0.8).setDepth(2);
        const heading = addLabel(this, cx, layout.headingY, view.heading, MAIN_FONT).setDepth(2);
        // Created after the panel, so the markers draw on top of it.
        const icons = this.add.graphics().setDepth(2);
        this.resultObjects.push(
            panelRect,
            heading,
            icons,
            addLabel(this, cx, layout.totalY, view.total, MAIN_FONT).setDepth(2),
            addLabel(this, cx, layout.retryY, view.retry, SUB_FONT, '#cccccc').setDepth(2),
            this.add.rectangle(cx, button.y + button.h / 2, button.w, button.h, 0x37474f).setDepth(2),
            addLabel(this, cx, button.y + button.h / 2, view.title, MAIN_FONT).setDepth(2),
        );
        view.rows.forEach((row, index) => {
            const y = layout.rowStartY + index * layout.rowGap;
            drawResultMarker(icons, row.marker, layout.iconX, y, RESULT_ICON_SIZE / 2, RESULT_MARKER_COLORS[row.marker]);
            this.resultObjects.push(addLeftLabel(this, layout.rowTextX, y, row.text, MAIN_FONT).setDepth(2));
        });
        if (view.newBest) {
            this.resultObjects.push(addLabel(this, cx, layout.newBestY, RESULT_NEW_BEST, SUB_FONT, '#ffeb3b').setDepth(2));
        }
        // Shown by update() once its delay has passed.
        for (const object of this.resultObjects) object.setVisible(resultVisible(this.state.result, 0));
    }

    private draw() {
        const { state, board } = this;
        board.clear();
        // Drawn past the edges so that a camera shake does not uncover the background.
        board
            .fillStyle(0x3b0d0d)
            .fillRect(-SHAKE_MARGIN, BLOCK_BOTTOM, SCREEN_WIDTH + 2 * SHAKE_MARGIN, this.scale.height - BLOCK_BOTTOM + SHAKE_MARGIN);
        const top = blocksTop(state.blocks);
        for (let row = 0; row < state.blocks.length; row++) {
            for (let col = 0; col < state.blocks[row].length; col++) {
                const block = state.blocks[row][col];
                if (isStanding(block)) this.drawBlock(board, row, col, top, block);
            }
        }
        board.fillStyle(stagePaddleColor(state.stage));
        board.fillRect(state.paddleX - PADDLE_WIDTH / 2, PADDLE_Y - PADDLE_HEIGHT / 2, PADDLE_WIDTH, PADDLE_HEIGHT);
        for (const ball of state.balls) {
            if (ball.wait <= 0) board.fillStyle(0xffeb3b).fillCircle(ball.x, ball.y, BALL_RADIUS);
            else board.lineStyle(2, 0xffeb3b).strokeCircle(state.paddleX, PADDLE_Y + 20, BALL_RADIUS);
        }
        const { x, y } = state.player;
        board.fillStyle(state.result === 'hit' ? 0xff5252 : 0x00e5ff).fillRect(x - PLAYER_W / 2, y - PLAYER_H / 2, PLAYER_W, PLAYER_H);
        this.scoreText.setText(scoreText(score(state).total));
        this.stageText.setText(stageText(state.stage, STAGE_COUNT));
    }

    /** Normal blocks take the row colour; hard blocks a solid frame-centred cell, cracked a crack line; explosive a marker. */
    private drawBlock(board: GameObjects.Graphics, row: number, col: number, top: number, block: Block) {
        const x = col * BLOCK_W;
        const y = top + row * BLOCK_H;
        if (block === 'normal') {
            board.fillStyle(ROW_COLORS[row]).fillRect(x + 1, y + 1, BLOCK_W - 2, BLOCK_H - 2);
            return;
        }
        if (block === 'explosive') {
            const cx = x + BLOCK_W / 2;
            const cy = y + BLOCK_H / 2;
            board
                .fillStyle(EXPLOSIVE_FILL)
                .fillRect(x + 1, y + 1, BLOCK_W - 2, BLOCK_H - 2)
                .fillStyle(0xffffff)
                .fillTriangle(cx - 9, cy, cx, cy - 8, cx + 9, cy)
                .fillTriangle(cx - 9, cy, cx, cy + 8, cx + 9, cy);
            return;
        }
        board.fillStyle(HARD_FILL).fillRect(x + 1, y + 1, BLOCK_W - 2, BLOCK_H - 2);
        board.lineStyle(2, HARD_EDGE).strokeRect(x + 4, y + 4, BLOCK_W - 8, BLOCK_H - 8);
        if (block !== 'cracked') return;
        const cx = x + BLOCK_W / 2;
        const cy = y + BLOCK_H / 2;
        board
            .lineBetween(cx - 14, y + 7, cx - 2, cy)
            .lineBetween(cx - 2, cy, cx - 12, y + BLOCK_H - 7)
            .lineBetween(cx + 2, cy - 3, cx + 14, y + 6);
    }
}
