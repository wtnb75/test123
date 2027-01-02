import { GameObjects, Input, Scene, Types } from 'phaser';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { FreshPressGate, onKeyDown } from 'input';
import { PARAMS } from '../params';
import { arrowFor, arrowPulse, type View } from '../logic/arrow';
import { sweepBomb } from '../logic/bomb';
import { holeCenter, startScroll, type Pt } from '../logic/board';
import { blockedHoles, initHoles, nextShiftAt, stepHoles, type HoleShift, type HoleState } from '../logic/holes';
import { LANDSCAPE, arrowTopMargin, stageLayout, type Layout } from '../logic/layout';
import {
    PAUSE_DIM_ALPHA, PAUSE_HINT, PAUSE_HINT_COLOR, PAUSE_HINT_OFFSET_Y, PAUSE_HINT_SIZE, PAUSE_LAYER_DEPTH,
    PAUSE_TITLE, PAUSE_TITLE_COLOR, PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE_SIZE, bindPauseTweens, createPause,
    resumeTweens,
} from '../logic/pause';
import {
    YELLOW_ARROW_COLOR,
    arrowStyle,
    changeLabel,
    judgeStrike,
    popState,
    showsArrow,
    splitDuePops,
    type Pop,
} from '../logic/pop';
import { MARK_HIT, MARK_WRONG } from '../logic/marks';
import { createGestureGuideView, type GestureGuide, type GestureGuideView } from 'gesture-guide';
import { GUIDE, createGuide } from '../logic/guide';
import { holeLook } from '../logic/popShape';
import { displaySeconds, isLowTime, remainingMs, timePulseScale } from '../logic/run';
import { PointerTracker } from '../logic/pointers';
import { afterClear, isTargetReached, newRun, runFrom, stageBoard, stageRules, startPlay, timeUpResult } from '../logic/stage';
import { combineScrollIn, edgeDelta, keyDelta } from '../logic/scroll';
import { firstSpawnAt, isSpawnDue, rollDecoys, stepSpawn } from '../logic/spawn';
import { PopView } from './PopView';
import { resolveStrike } from '../logic/streak';
import { createCatVeil, playBombHit, playCatHit, playMiss, playMoleHit, playStreakAnnounce } from './fx';
import { DEPTH, UI_FONT, applyLayout, fadeInScene } from './ui';
import { resolveStage } from 'dev-stage';

// 36 px stays 14 px or more on screen at the smallest view (AGENTS.md 4.6)
const HUD_STYLE = { fontFamily: UI_FONT, fontSize: '36px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 };
const LOW_TIME_COLOR = '#ff5252';
/** The "+Ns" a clock adds (docs/spec/items.md): blue, to tell it from the yellow "+N" of a mole. */
const CLOCK_TEXT_COLOR = '#40c4ff';
/** The "+50" of a golden mole (docs/spec/golden-mole.md): gold, to tell it from a mole's yellow "+N". */
const GOLDEN_TEXT_COLOR = '#ffc400';
const ARROW_OUTLINE_COLOR = 0xffffff;
// Board and hole look (docs/spec.md "Game board")
const GRASS_COLOR = 0x3a8f3f;
const GRASS_LIGHT = 0x54a854;
const GRASS_DARK = 0x2e7a34;
const GRASS_TUFT = 0x2b6f2e;
const MOUND_COLOR = 0x7b5634;
const HOLE_COLOR = 0x2f1b0f;
const HOLE_INNER_COLOR = 0x1b0f08;
const HOLE_SHADOW_COLOR = 0x100804;

/** A deterministic number in [0, 1) from `n`, so the grass pattern is the same every run. */
const hash = (n: number): number => {
    const s = Math.sin(n * 12.9898) * 43758.5453;
    return s - Math.floor(s);
};
const GRASS_TILE_PX = 640;
const GRASS_TEX_KEY = 'moleroam-grass';
const HOLE_TEX_KEY = 'moleroam-hole';

/** Bakes the subtle, static grass pattern into one seamless tile (generated once, reused by later Scenes). */
const ensureGrassTexture = (scene: Scene): void => {
    if (scene.textures.exists(GRASS_TEX_KEY)) return;
    const T = GRASS_TILE_PX;
    const g = scene.make.graphics({}, false);
    g.fillStyle(GRASS_COLOR, 1);
    g.fillRect(0, 0, T, T);
    const patches = (color: number, alpha: number, count: number, seed: number) => {
        g.fillStyle(color, alpha);
        for (let i = 0; i < count; i++) {
            const x = hash(seed + i * 1.618) * T;
            const y = hash(seed * 2.3 + i * 2.414) * T;
            const w = 80 + hash(seed + i * 3.7) * 150;
            const h = 50 + hash(seed + i * 5.3) * 95;
            // draw wrapped copies so the tile repeats without a seam
            for (const dx of [-T, 0, T]) {
                for (const dy of [-T, 0, T]) g.fillEllipse(x + dx, y + dy, w, h);
            }
        }
    };
    patches(GRASS_LIGHT, 0.12, 6, 1.7);
    patches(GRASS_DARK, 0.12, 6, 9.2);
    g.lineStyle(4, GRASS_TUFT, 0.28);
    for (let i = 0; i < 8; i++) {
        const x = 18 + hash(3.1 + i * 1.31) * (T - 36);
        const y = 28 + hash(7.7 + i * 2.17) * (T - 40);
        const h = 10 + hash(5.5 + i * 1.7) * 10;
        g.lineBetween(x, y, x - 4, y - h);
        g.lineBetween(x, y, x + 1, y - h - 2);
        g.lineBetween(x, y, x + 5, y - h + 2);
    }
    g.generateTexture(GRASS_TEX_KEY, T, T);
    g.destroy();
};

/** Bakes the mound, hole and inner shading into one texture (generated once, reused by later Scenes). */
const ensureHoleTexture = (scene: Scene): void => {
    if (scene.textures.exists(HOLE_TEX_KEY)) return;
    const look = holeLook();
    const w = look.mound.rx * 2;
    const h = look.mound.ry * 2;
    const cx = w / 2;
    const cy = h / 2;
    const g = scene.make.graphics({}, false);
    g.fillStyle(MOUND_COLOR, 1);
    g.fillEllipse(cx, cy, w, h);
    g.fillStyle(HOLE_COLOR, 1);
    g.fillEllipse(cx, cy, look.hole.rx * 2, look.hole.ry * 2);
    g.fillStyle(HOLE_INNER_COLOR, 1);
    g.fillEllipse(cx, cy + 2, look.hole.rx * 1.72, look.hole.ry * 1.25);
    g.fillStyle(HOLE_SHADOW_COLOR, 0.8);
    g.fillEllipse(cx, cy - look.hole.ry * 0.42, look.hole.rx * 1.62, look.hole.ry * 0.75);
    g.generateTexture(HOLE_TEX_KEY, w, h);
    g.destroy();
};
/** Where the score line sits, under the stage name. */
const HUD_SCORE_Y = 56;
const NO_HOLES: readonly number[] = [];

type Phase = 'playing' | 'ending';

export class Game extends Scene {
    protected phase: Phase = 'playing';
    protected elapsedMs = 0;
    private endingElapsedMs = 0;
    private nextSpawn = 0;
    private score = 0;
    /** The stage being played, from 1 (docs/spec/stages.md). */
    private stage = 1;
    /** What the Scene after `ending` is started with; decided when `ending` begins. */
    private next: { key: 'StageClear' | 'Result'; data: object } = { key: 'Result', data: {} };
    /** Consecutive mole hits (docs/spec.md "streak"); a miss or a cat hit starts it over. */
    private streak = 0;
    /** Time the clocks have added this run (docs/spec/items.md); there is no cap. */
    private bonusMs = 0;
    /**
     * The pops a bomb cleared at `now`: a strike on one of them in the same frame does nothing
     * (docs/spec/items.md bomb "same frame").
     */
    private blast: { now: number; pops: Pop[] } | null = null;
    protected live: PopView[] = [];
    /** Delayed pops (sequence combo) whose hole and slot are reserved, not shown until their start time. */
    protected pending: Pop[] = [];
    /** Which positions have a hole (docs/spec/moving-holes.md). */
    protected holes: HoleState = { open: [], lockedUntil: new Map(), shifts: 0 };
    /** The random source of the hole shifts, apart from the one the spawns use, so the spawns never change. */
    protected holeRand: () => number = Math.random;
    private holeShapes: GameObjects.Image[] = [];
    private arrows: GameObjects.Triangle[] = [];
    private scoreText!: GameObjects.Text;
    private timeText!: GameObjects.Text;
    private scoreShown = -1;
    private timeShown = -1;
    private timeLow = false;
    private timeScale = 1;
    private veil!: GameObjects.Rectangle;
    private cursors!: Types.Input.Keyboard.CursorKeys;
    /** Arrows held through a pause count only once pressed again. */
    private gate = new FreshPressGate();
    /** Follows the pressed pointers (mouse and fingers) from press to release. */
    protected readonly pointers = new PointerTracker((id) => this.input.manager.pointers[id]?.isDown ?? false);
    /** Last observed mouse position in canvas coordinates; null for touch or outside the canvas. */
    private mouse: Pt | null = null;
    /** The layout chosen when this Scene started; it never changes during the run. */
    protected layout: Layout = LANDSCAPE;
    protected readonly view: View = { x: 0, y: 0, w: LANDSCAPE.viewW, h: LANDSCAPE.viewH };
    /** Auto-pause of this run (docs/spec/pause.md); the Title's demo never pauses. */
    private pause = createPause();
    /** Veil and texts shown over everything while auto-paused (null in the demo). */
    private pauseLayer: GameObjects.Container | null = null;
    /** The first-operation guide's state (docs/spec/effects.md). */
    private guide: GestureGuide = createGuide();
    /** The first-operation guide's drawing (null until setupGuide; the demo never creates it). */
    private guideView: GestureGuideView | null = null;
    /** The message at the screen centre while `ending`; hidden while paused so it doesn't sit under "PAUSED". */
    private endingText: GameObjects.Text | null = null;

    /** `key` lets the Title's demo scene (a subclass) register under its own name. */
    constructor(key = 'Game') {
        super(key);
    }

    create(data?: unknown) {
        const run = runFrom(data);
        this.layout = this.chooseLayout(data);
        this.view.w = this.layout.viewW;
        this.view.h = this.layout.viewH;
        const play = startPlay(run);
        this.phase = 'playing';
        this.elapsedMs = play.elapsedMs;
        this.endingElapsedMs = 0;
        this.nextSpawn = firstSpawnAt();
        this.stage = play.stage;
        this.score = play.score;
        this.streak = play.streak;
        this.bonusMs = play.bonusMs;
        this.blast = null;
        this.live = [];
        this.pending = [];
        this.arrows = [];
        this.holes = initHoles(this.holeRand, this.layout, stageBoard(play.stage).openHoleCount);
        this.pointers.clear();
        this.mouse = null;
        this.scoreShown = -1;
        this.timeShown = -1;
        this.timeLow = false;
        this.timeScale = 1;
        this.pause = createPause();
        this.pauseLayer = null;
        this.endingText = null;
        this.guide = createGuide();
        this.guideView = null;

        this.drawBoard();
        this.createHud();
        this.setupGuide();
        this.createArrows();
        this.veil = createCatVeil(this, this.layout);
        this.beginScene();
        const start = startScroll(this.layout);
        this.cameras.main.setScroll(start.x, start.y);
        this.setupInput();
        this.setupPause();
        this.events.once('shutdown', () => this.teardownInput());
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle: a read-only snapshot for the
            // browser QA scripts (positions are canvas coordinates). The game publishes `__qa`, the demo `__qaDemo`.
            const cam = this.cameras.main;
            const key = this.sys.settings.key === 'Demo' ? '__qaDemo' : '__qa';
            Object.defineProperty(window, key, {
                configurable: true,
                get: () => ({
                    ...(key === '__qa' ? {
                        scene: 'Game',
                        gotoStage: (n: unknown) => {
                            const stage = resolveStage(n, PARAMS.stageBoards.length);
                            if (stage !== null) this.scene.restart({ ...newRun(), stage });
                        },
                    } : {}),
                    phase: this.phase,
                    stage: this.stage,
                    target: stageRules(this.stage).targetScore,
                    score: this.score,
                    streak: this.streak,
                    remainingMs: remainingMs(this.elapsedMs, this.bonusMs),
                    layout: { viewW: this.layout.viewW, viewH: this.layout.viewH, cols: this.layout.cols, rows: this.layout.rows },
                    camera: { w: cam.width, h: cam.height },
                    scroll: { x: cam.scrollX, y: cam.scrollY },
                    openHoles: this.holes.open.flatMap((o, i) => (o ? [i] : [])),
                    holeShifts: this.holes.shifts,
                    openingHoles: [...this.holes.lockedUntil].filter(([, until]) => until > this.elapsedMs).map(([h]) => h),
                    arrowsShown: this.arrows.filter((a) => a.visible).length,
                    pops: this.live.map((v) => ({
                        hole: v.pop.hole,
                        kind: v.pop.kind,
                        decoy: v.pop.decoy === true,
                        state: popState(v.pop, this.elapsedMs),
                        x: v.center.x - cam.scrollX,
                        y: v.center.y - cam.scrollY,
                    })),
                }),
            });
            this.events.once('shutdown', () => {
                delete (window as unknown as Record<string, unknown>)[key];
            });
        }
    }

    // --- hooks the Title's demo (a subclass) replaces; the game itself keeps these as they are ---

    /** The layout for this run: the window's orientation with the stage's board size when the Scene starts. */
    protected chooseLayout(data?: unknown): Layout {
        return stageLayout(applyLayout(this), runFrom(data).stage);
    }

    /** A new Scene fades in from black. */
    protected beginScene(): void {
        fadeInScene(this);
    }

    /** Arrow keys, pointers and Space. */
    protected setupInput(): void {
        this.cursors = this.input.keyboard!.createCursorKeys();
        this.gate = new FreshPressGate(); // a restart reuses the Scene
        this.bindInput();
    }

    protected teardownInput(): void {
        this.unbindInput();
    }

    /** The first-operation guide (docs/spec/effects.md): the real Game draws it, the Title's demo has none. */
    protected setupGuide(): void {
        this.guideView = createGestureGuideView(this, GUIDE, { depth: DEPTH.guide, fixed: true });
    }

    /** Advances and draws the guide while it shows: a hand sliding along a track, then tapping with a ring. */
    protected updateGuide(dtMs: number): void {
        if (!this.guideView) return;
        this.guide.advance(dtMs);
        this.guideView.draw(this.guide, this.layout.viewW / 2, Math.round(this.layout.viewH * 0.7));
    }

    /** The auto-pause veil and its hidden/blur triggers (docs/spec/pause.md); the demo has neither. */
    protected setupPause(): void {
        const cx = this.layout.viewW / 2;
        const cy = this.layout.viewH / 2;
        this.pauseLayer = createPauseOverlay(this, {
            width: this.layout.viewW,
            height: this.layout.viewH,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: {
                x: cx,
                y: cy + PAUSE_TITLE_OFFSET_Y,
                text: PAUSE_TITLE,
                style: { fontFamily: UI_FONT, fontSize: `${PAUSE_TITLE_SIZE}px`, color: PAUSE_TITLE_COLOR },
            },
            hint: {
                x: cx,
                y: cy + PAUSE_HINT_OFFSET_Y,
                text: PAUSE_HINT,
                style: { fontFamily: UI_FONT, fontSize: `${PAUSE_HINT_SIZE}px`, color: PAUSE_HINT_COLOR },
            },
        });
        bindPauseTriggers(this, this.pause);
        bindPauseTweens(this, this.tweens);
    }

    /** The game time to advance this frame in ms, or null while auto-paused (the last frame stays on screen). */
    protected frameTimeMs(deltaMs: number): number | null {
        const wasPaused = this.pause.isPaused;
        const dt = this.pause.frame(deltaMs) * 1000;
        this.syncPause(wasPaused);
        return this.pause.isPaused ? null : dt;
    }

    /** Shows the pause veil while paused; on the frame it begins or ends, pauses/resumes the effects and drops input. */
    private syncPause(wasPaused: boolean) {
        const paused = this.pause.isPaused;
        this.pauseLayer?.setVisible(paused);
        this.endingText?.setVisible(!paused);
        if (this.pause.pausedThisFrame) {
            // Drop the input in flight: fingers are ignored until lifted, keys count as released.
            this.pointers.clear();
            this.input.keyboard?.resetKeys();
            this.gate.requireFreshPress();
            // Cut a running shake so the veil never sits on a shifted view.
            this.cameras.main.shakeEffect.reset();
            // Tweens are the effects' time: they stand still while paused.
            this.tweens.pauseAll();
        } else if (wasPaused && !paused) {
            resumeTweens(this.tweens);
        }
    }

    update(_time: number, delta: number) {
        const dt = this.frameTimeMs(delta);
        if (dt === null) return; // time stands still; the last frame stays under the veil
        if (this.phase === 'ending') {
            this.updateEnding(dt);
            return;
        }
        // Order per docs/spec.md "Game phases": taps (already handled as input events), then the time
        // runs down, then the ending check; only a running frame moves the view and advances the pops.
        this.blast = null;
        this.elapsedMs += dt;
        if (remainingMs(this.elapsedMs, this.bonusMs) <= 0) {
            this.timeUp();
            return;
        }
        this.scrollStep(dt);
        this.releasePending();
        this.updatePops();
        this.shiftHoles();
        this.spawnStep();
        this.updateArrows();
        this.updateHud();
        this.updateGuide(dt);
    }

    // --- creation -----------------------------------------------------------------------------

    private drawBoard() {
        ensureGrassTexture(this);
        ensureHoleTexture(this);
        const { boardW, boardH } = this.layout;
        this.add.tileSprite(0, 0, boardW, boardH, GRASS_TEX_KEY).setOrigin(0, 0);
        const look = holeLook();
        // One image per position (mound, hole and its inner shading in one texture), so a hole shrinks or grows
        // as one; a closed position shows grass only.
        this.holeShapes = [];
        for (let i = 0; i < this.layout.cols * this.layout.rows; i++) {
            const c = holeCenter(i, this.layout);
            const open = this.holes.open[i];
            const shape = this.add
                .image(c.x, c.y + look.hole.cy, HOLE_TEX_KEY)
                .setScale(open ? 1 : 0)
                .setVisible(open);
            this.holeShapes.push(shape);
        }
    }

    /** The shift is due: close and open holes, and show it as a shrink and a grow of `holeTransitionMs`. */
    private shiftHoles() {
        if (this.elapsedMs < nextShiftAt(this.holes)) return;
        const shift = stepHoles(this.holes, this.elapsedMs, this.usedHoles(), this.holeRand);
        if (shift) this.animateShift(shift);
    }

    private animateShift(shift: HoleShift) {
        for (const i of shift.closed) {
            const shape = this.holeShapes[i];
            this.tweens.killTweensOf(shape);
            this.tweens.add({
                targets: shape,
                scale: 0,
                duration: PARAMS.holeTransitionMs,
                onComplete: () => shape.setVisible(false),
            });
        }
        for (const i of shift.opened) {
            const shape = this.holeShapes[i];
            this.tweens.killTweensOf(shape);
            shape.setScale(0).setVisible(true);
            this.tweens.add({ targets: shape, scale: 1, duration: PARAMS.holeTransitionMs });
        }
    }

    protected createHud() {
        this.add.text(PARAMS.hudMargin, 12, `STAGE ${this.stage}`, HUD_STYLE).setScrollFactor(0).setDepth(DEPTH.hud);
        this.scoreText = this.add.text(PARAMS.hudMargin, HUD_SCORE_Y, '', HUD_STYLE).setScrollFactor(0).setDepth(DEPTH.hud);
        // right aligned, and scaled from its top-right corner so it never moves off the screen edge
        this.timeText = this.add
            .text(this.layout.viewW - PARAMS.hudMargin, 12, '', HUD_STYLE)
            .setOrigin(1, 0)
            .setScrollFactor(0)
            .setDepth(DEPTH.hud);
        this.add
            .circle(this.layout.viewW / 2, this.layout.viewH / 2, 14)
            .setStrokeStyle(3, 0xffffff)
            .setScrollFactor(0)
            .setDepth(DEPTH.hud);
        this.updateHud();
    }

    private createArrows() {
        for (let i = 0; i < PARAMS.maxActiveLate; i++) {
            const arrow = this.add
                .triangle(0, 0, 0, -16, 40, 0, 0, 16, YELLOW_ARROW_COLOR)
                .setScrollFactor(0)
                .setDepth(DEPTH.arrow)
                .setVisible(false);
            this.arrows.push(arrow);
        }
    }

    // --- input --------------------------------------------------------------------------------

    private bindInput() {
        this.input.on('pointerdown', this.onPointerDown, this);
        this.input.on('pointermove', this.onPointerMove, this);
        this.input.on('pointerup', this.onPointerUp, this);
        this.input.on('gameout', this.onGameOut, this);
        this.input.keyboard!.on('keydown', this.noteKey, this);
        onKeyDown(this, (key, event) => this.onKey(key, event));
    }

    private unbindInput() {
        this.input.off('pointerdown', this.onPointerDown, this);
        this.input.off('pointermove', this.onPointerMove, this);
        this.input.off('pointerup', this.onPointerUp, this);
        this.input.off('gameout', this.onGameOut, this);
        this.input.keyboard?.off('keydown', this.noteKey, this);
    }

    private noteKey(event: KeyboardEvent) {
        this.gate.noteKeyDown(event.keyCode, event.repeat);
    }

    private onPointerDown(p: Input.Pointer) {
        // Only the left mouse button counts (also for the click that resumes).
        if (!p.wasTouch && p.button !== 0) return;
        // The pause takes the tap: while paused it resumes (also during `ending`), and it never presses or drags.
        if (!this.pause.acceptPointerDown()) return;
        if (this.phase !== 'playing') return;
        this.pointers.press(p.id, p.wasTouch, p.x, p.y);
        if (p.wasTouch) this.mouse = null;
    }

    private onPointerMove(p: Input.Pointer) {
        if (!p.wasTouch) this.mouse = { x: p.x, y: p.y };
        // While paused, or from a trigger until its first frame, movement reaches neither the scroll nor a drag.
        if (this.pause.takesInput || this.phase !== 'playing') return;
        const delta = this.pointers.move(p.id, p.x, p.y);
        if (delta) this.scrollBy(delta);
    }

    private onPointerUp(p: Input.Pointer) {
        if (!p.wasTouch && p.button !== 0) return;
        // A tap that resumed, or was pressed while paused, never whacks on lifting either.
        if (this.pause.takesInput) return;
        if (this.phase !== 'playing') return;
        const inside = p.x >= 0 && p.x <= this.layout.viewW && p.y >= 0 && p.y <= this.layout.viewH;
        const at = this.pointers.release(p.id, p.x, p.y, inside);
        if (at) this.strike(at.x, at.y);
    }

    private onGameOut() {
        this.mouse = null;
    }

    /** Fresh Space and Enter go through shared/input's onKeyDown, so one press acts once. */
    private onKey(key: string, event: KeyboardEvent) {
        if (key === ' ') this.onSpace(event);
        else if (key === 'Enter') this.onEnter(event);
    }

    /** Enter only drives the auto-pause: a fresh press resumes a paused run; the game itself has no Enter action. */
    private onEnter(event: KeyboardEvent) {
        this.pause.acceptKeyDown(event.keyCode, event.repeat);
    }

    /** Space hits under the mouse cursor if there is one, otherwise at the screen center. */
    private onSpace(event: KeyboardEvent) {
        // The pause decides: a fresh Space while paused resumes instead of whacking; a repeat never whacks.
        if (!this.pause.acceptKeyDown(event.keyCode, event.repeat)) return;
        if (this.phase !== 'playing') return;
        const at = this.mouse ?? { x: this.layout.viewW / 2, y: this.layout.viewH / 2 };
        this.strike(at.x, at.y);
    }

    protected scrollStep(delta: number) {
        const k = keyDelta(
            this.gate.isHeld(this.cursors.left),
            this.gate.isHeld(this.cursors.right),
            this.gate.isHeld(this.cursors.up),
            this.gate.isHeld(this.cursors.down),
            delta,
        );
        const e = this.mouse && !this.input.activePointer.isDown ? edgeDelta(this.mouse, delta, this.layout) : { x: 0, y: 0 };
        this.scrollBy(k, e);
    }

    protected scrollBy(...deltas: Pt[]) {
        if (deltas.some((d) => d.x !== 0 || d.y !== 0)) this.guide.act();
        const cam = this.cameras.main;
        const next = combineScrollIn(this.layout, { x: cam.scrollX, y: cam.scrollY }, deltas);
        cam.setScroll(next.x, next.y);
    }

    // --- play ---------------------------------------------------------------------------------

    /**
     * A strike at canvas position (sx, sy), judged at game time `now`: a player's tap is an input event, so it is
     * judged at the time of the last update; the demo bot judges at the start of its frame (see DemoGame).
     */
    protected strike(sx: number, sy: number, now = this.elapsedMs) {
        if (this.phase !== 'playing') return;
        this.guide.act();
        const cam = this.cameras.main;
        const at = { x: cam.scrollX + sx, y: cam.scrollY + sy };
        const hit = judgeStrike(at, this.live.map((v) => v.pop), now, this.layout);
        const view = this.live.find((v) => v.pop === hit);
        if (!hit || !view) {
            // A strike at a pop the bomb cleared in this frame does nothing (docs/spec/items.md bomb "same frame").
            if (this.blast && this.blast.now === now && judgeStrike(at, this.blast.pops, now, this.layout)) return;
            const miss = resolveStrike(this.score, this.streak, 'miss');
            this.score = miss.score;
            this.streak = miss.streak;
            playMiss(this, at.x, at.y, this.layout);
            return;
        }
        const result = resolveStrike(this.score, this.streak, hit.kind);
        this.score = result.score;
        this.streak = result.streak;
        if (hit.kind === 'bomb') {
            // the blast clears and scores the up pops in view (docs/spec/items.md bomb); the streak is unchanged
            const blast: View = { x: cam.scrollX, y: cam.scrollY, w: this.layout.viewW, h: this.layout.viewH };
            const sweep = sweepBomb(hit, this.live.map((v) => v.pop), this.score, now, blast, this.layout);
            this.score = sweep.score;
            const cleared = this.live.filter((v) => sweep.cleared.includes(v.pop));
            this.live = this.live.filter((v) => v !== view && !sweep.cleared.includes(v.pop));
            this.blast = { now, pops: sweep.cleared };
            playBombHit(this, view, cleared, sweep.gained, this.layout);
            if (this.reachedTarget()) this.clearStage();
            return;
        }
        this.live = this.live.filter((v) => v !== view);
        if (hit.kind === 'clock') {
            this.bonusMs += PARAMS.itemTimeBonusMs;
            playMoleHit(this, view, `+${PARAMS.itemTimeBonusMs / 1000}s`, this.layout, CLOCK_TEXT_COLOR);
        } else if (hit.kind === 'mole' || hit.kind === 'golden') {
            playMoleHit(
                this,
                view,
                `${MARK_HIT} ${changeLabel(result.applied)}`,
                this.layout,
                hit.kind === 'golden' ? GOLDEN_TEXT_COLOR : undefined,
            );
            if (result.announce !== null) this.announceStreak(result.announce);
        } else {
            playCatHit(this, view, `${MARK_WRONG} ${changeLabel(result.applied)}`, this.veil, this.layout);
        }
        if (this.reachedTarget()) this.clearStage();
    }

    /** The total score has reached this stage's target. The Title's demo (a subclass) has no target. */
    protected reachedTarget(): boolean {
        return isTargetReached(this.score, this.stage);
    }

    /** The stage is cleared the moment the target is reached; the time left is dropped. */
    private clearStage() {
        const after = afterClear({ stage: this.stage, score: this.score, streak: this.streak });
        if (after.kind === 'next') {
            this.next = { key: 'StageClear', data: after.run };
            this.enterEnding(`STAGE ${this.stage} CLEAR!`, '72px');
        } else {
            this.next = { key: 'Result', data: after.result };
            this.enterEnding('ALL CLEAR!', '96px');
        }
    }

    protected timeUp() {
        this.next = { key: 'Result', data: timeUpResult({ stage: this.stage, score: this.score, streak: this.streak }) };
        this.enterEnding('TIME UP!', '96px');
    }

    /** The streak multiplier went up. The Title's demo (a subclass) keeps this silent. */
    protected announceStreak(multiplier: number): void {
        playStreakAnnounce(this, this.layout, multiplier);
    }

    private updatePops() {
        for (const view of [...this.live]) {
            const state = popState(view.pop, this.elapsedMs);
            if (state === 'up' && !view.isUp) view.rise();
            if (state === 'gone') {
                this.live = this.live.filter((v) => v !== view);
                view.retract();
            }
        }
    }

    /** Holes in use: shown pops and delayed (sequence) pops that have reserved their hole and slot. */
    private usedHoles(): number[] {
        return [...this.live.map((v) => v.pop.hole), ...this.pending.map((p) => p.hole)];
    }

    /** Shows the delayed pops whose start time has come; game time (and so the delay) stands still while paused. */
    private releasePending() {
        if (this.pending.length === 0) return; // nothing waiting: no allocation per frame
        const { due, waiting } = splitDuePops(this.pending, this.elapsedMs);
        this.pending = waiting;
        for (const pop of due) this.live.push(new PopView(this, pop, this.layout));
    }

    /** At most one spawn check per update, however large the frame step. */
    private spawnStep() {
        const used = this.usedHoles();
        // Closed and still-opening holes take no pop; they are only worked out when a check is due
        const blocked = isSpawnDue(this.elapsedMs, this.nextSpawn) ? blockedHoles(this.holes, this.elapsedMs) : NO_HOLES;
        const rates = stageRules(this.stage);
        const { plan, scheduledAt } = stepSpawn(this.elapsedMs, this.nextSpawn, used, Math.random, this.layout, blocked, rates);
        for (const p of rollDecoys(plan, Math.random)) {
            // A sequence pop starts later (`delayMs`): its hole and slot stay reserved in `pending` until then.
            const delayMs = p.delayMs ?? 0;
            const pop: Pop = { hole: p.hole, kind: p.kind, spawnedAt: this.elapsedMs + delayMs, decoy: p.decoy };
            if (delayMs > 0) this.pending.push(pop);
            else this.live.push(new PopView(this, pop, this.layout));
        }
        this.nextSpawn = scheduledAt;
    }

    private updateArrows() {
        const cam = this.cameras.main;
        this.view.x = cam.scrollX;
        this.view.y = cam.scrollY;
        let used = 0;
        const topMargin = arrowTopMargin(this.layout);
        for (const v of this.live) {
            if (!showsArrow(v.pop, this.elapsedMs) || used >= this.arrows.length) continue;
            const arrow = arrowFor(v.center, this.view, topMargin);
            if (!arrow) continue;
            const style = arrowStyle(v.pop);
            const scale = PARAMS.arrowScale * arrowPulse(this.elapsedMs);
            const shape = this.arrows[used]
                .setPosition(arrow.x, arrow.y)
                .setRotation(arrow.angle)
                .setScale(scale)
                .setFillStyle(style.color)
                .setVisible(true);
            // the line width is scaled with the shape, so divide by the scale to draw exactly `outlinePx`;
            // no outline at all (not a zero-width one) for the plain yellow arrows
            if (style.outlinePx > 0) shape.setStrokeStyle(style.outlinePx / scale, ARROW_OUTLINE_COLOR);
            else shape.setStrokeStyle();
            used++;
        }
        for (let i = used; i < this.arrows.length; i++) this.arrows[i].setVisible(false);
    }

    protected updateHud() {
        if (this.score !== this.scoreShown) {
            this.scoreShown = this.score;
            this.scoreText.setText(`SCORE ${this.score} / ${stageRules(this.stage).targetScore}`);
        }
        const remaining = remainingMs(this.elapsedMs, this.bonusMs);
        const seconds = displaySeconds(remaining);
        if (seconds !== this.timeShown) {
            this.timeShown = seconds;
            this.timeText.setText(`TIME ${seconds}`);
        }
        const low = isLowTime(remaining);
        if (low !== this.timeLow) {
            this.timeLow = low;
            this.timeText.setColor(low ? LOW_TIME_COLOR : HUD_STYLE.color);
        }
        const scale = timePulseScale(remaining);
        if (scale !== this.timeScale) {
            this.timeScale = scale;
            this.timeText.setScale(scale);
        }
    }

    // --- ending -------------------------------------------------------------------------------

    protected enterEnding(message: string, fontSize: string) {
        this.phase = 'ending';
        this.live.forEach((v) => v.destroy());
        this.live = [];
        this.pending = [];
        this.arrows.forEach((a) => a.setVisible(false));
        this.pointers.clear();
        this.guideView?.clear();
        this.updateHud();
        this.endingText = this.add
            .text(this.layout.viewW / 2, this.layout.viewH / 2, message, { ...HUD_STYLE, fontSize, strokeThickness: 8 })
            .setOrigin(0.5)
            .setScrollFactor(0)
            .setDepth(DEPTH.hud)
            .setVisible(!this.pause.isPaused);
    }

    private updateEnding(delta: number) {
        this.endingElapsedMs += delta;
        if (this.endingElapsedMs >= PARAMS.endingMs) this.scene.start(this.next.key, this.next.data);
    }
}
