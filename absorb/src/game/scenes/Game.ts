import { GameObjects, Input, Math as PhaserMath, Scene, type Types } from 'phaser';
import {
    AbsorbEffects, absorbRingProgress, absorbRingRadius, edgeAlpha, edgeWidth, lerpColor, suckCoord, suckProgress,
    suckRadius, trailAlpha, trailProgress, type Suck
} from '../logic/absorbFx';
import { bossScore } from '../logic/boss';
import { ButtonEffects, buttonPressKind } from '../logic/buttonFx';
import {
    ABSORB_RING_WIDTH, ABSORB_TRAIL_COUNT, DEBRIS_COUNT, ENDING_DURATION, ENEMY_BULLET_RADIUS,
    FIELD_EDGE_ALPHA, FIELD_EDGE_WIDTH, HIT_RING_WIDTH, MULTIKILL_FONT_BASE, PAUSE_DIM_ALPHA,
    RELEASE_RADIUS, RELEASE_SHAKE_AMPLITUDE, RELEASE_SHAKE_DURATION, SPLIT_RING_WIDTH,
    LEECH_PARTICLE_RADIUS, LEECH_TETHER_ALPHA, PLAYER_RADIUS,
    POWERUP_ITEM_RADIUS, POWERUP_PICKUP_RING_WIDTH, STOCK_MAX, type DefeatKind
} from '../logic/constants';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { FreshPressGate } from 'input';
import { createPause } from '../logic/pause';
import {
    StartEffects, chargeRadius, startRingProgress, startRingRadius, startRingWidth
} from '../logic/startFx';
import { SplitEffects, splitRingProgress, splitRingRadius } from '../logic/splitFx';
import { DropFlashes } from '../logic/carrierFx';
import { previewKills } from '../logic/previewFx';
import { PickupEffects, edgeShowsBoost, pickupRingProgress, pickupRingRadius, powerupColor } from '../logic/powerup';
import { DrainParticles, StockFlash, fieldTint, hasTether, leechDrainRate, particleCoord, tetherWidth } from '../logic/leech';
import {
    DebrisEffects, debrisColor, debrisPieceX, debrisPieceY, debrisProgress, debrisRadius
} from '../logic/debrisFx';
import {
    ReleaseEffects, releaseRingProgress, releaseRingRadius, releaseRingWidth, startsShake
} from '../logic/releaseFx';
import {
    MultiKillEffects, counterCenter, counterFontSize, counterLabel, multiKillColor, popScale, resultFontSize, resultLabel,
    resultProgress, resultRise, resultStart, reusesCounterSpot, topLimit, type KillCounter, type KillResult
} from '../logic/multikillFx';
import { HitEffects, edgeFrames, hitEdgeFade, hitRingAlpha, hitRingProgress, hitRingRadius, hitTintAlpha } from '../logic/hitFx';
import {
    bossEvent, defeatRingProgress, defeatRingRadius, fadeAlpha, scorePopupProgress, scorePopupRise
} from '../logic/effects';
import type { Enemy } from '../logic/enemy';
import { TouchRoles, pointersToAdd } from '../logic/touchRoles';
import { releaseButtons } from '../logic/buttons';
import { computeScreenSize } from '../logic/screen';
import { World, type Input as WorldInput } from '../logic/world';
import { BOSS_CSS_COLOR, COLORS, TEXT_CSS_COLOR, cssColor } from './colors';
import { normalizeBreakdown } from '../logic/breakdown';
import { drawEnemy, drawPreviewRing } from './enemyDraw';
import { Hud } from './hudDraw';

/** Hit tint / edge band sit over every play-area layer (popups at 5) and under the HUD and release button (10, 11). */
const HIT_LAYER_DEPTH = 8;
/** The pause veil and texts sit over everything, the HUD and release button (10, 11) included. */
const PAUSE_LAYER_DEPTH = 20;
const PAUSE_TITLE_CSS_COLOR = '#ffffff';
const PAUSE_HINT_CSS_COLOR = '#aaaaaa';
/** Pause texts: sizes as on the game-over screen, centred just around the middle of the screen. */
const PAUSE_TITLE_SIZE = 56;
const PAUSE_HINT_SIZE = 22;
const PAUSE_TITLE_OFFSET_Y = -20;
const PAUSE_HINT_OFFSET_Y = 40;

/** The field's fill opacity with an empty stock, and how much more it gains as the stock fills up. */
const FIELD_FILL_REST_ALPHA = 0.06;
const FIELD_FILL_STOCK_ALPHA = 0.2;

/** Debris colors per enemy kind, worked out once. */
const DEBRIS_COLORS: Record<DefeatKind, number> = {
    grunt: debrisColor('grunt', COLORS.grunt),
    shooter: debrisColor('shooter', COLORS.shooter),
    heavy: debrisColor('heavy', COLORS.heavy),
    rammer: debrisColor('rammer', COLORS.rammer),
    splitter: debrisColor('splitter', COLORS.splitter),
    armored: debrisColor('armored', COLORS.armored),
    carrier: debrisColor('carrier', COLORS.carrier),
    leech: debrisColor('leech', COLORS.leech)
};

const DEFEAT_RING_LINE = 6;
const SCORE_POPUP_FONT_SIZE = 32;

/** A counter's bound text, the kill count it shows and where it was last drawn. */
interface CounterView {
    text: GameObjects.Text;
    kills: number;
    x: number;
    y: number;
}

/** A result's bound text and its start centre. */
interface ResultView {
    text: GameObjects.Text;
    x: number;
    y: number;
}

interface TextLook {
    text: string;
    fontSize: number;
    color: number;
}

function hasCounter(counters: readonly KillCounter[], id: number): boolean {
    for (const c of counters) if (c.id === id) return true;
    return false;
}

type Keys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'x' | 'enter' | 'space' | 'z', Input.Keyboard.Key>;

export class Game extends Scene {
    protected world: World;
    private keys: Keys;
    /** Movement keys held through a pause count only once pressed again. */
    private gate = new FreshPressGate();
    private gfx: GameObjects.Graphics;
    /** The HUD of this run; recreated on every scene start. */
    private hud: Hud;
    /** Defeat rings, drawn over the play area but under the HUD. */
    private fxGfx: GameObjects.Graphics;
    private popupText: GameObjects.Text;
    /** The boss and its HP as of the previous frame, to spot hits and the kill. */
    private lastBoss: Enemy | null = null;
    private lastBossHp = 0;
    private readonly absorbFx = new AbsorbEffects();
    private readonly debrisFx = new DebrisEffects();
    private readonly releaseFx = new ReleaseEffects();
    /** Enemies the current stock would finish (preview rings) and the scratch list used to find them. */
    private readonly previewHits: Enemy[] = [];
    private readonly previewScratch: Enemy[] = [];
    private readonly splitFx = new SplitEffects();
    private readonly dropFlashes = new DropFlashes();
    private readonly pickupFx = new PickupEffects();
    /** The stock gauge's red cue after a leech drains stock, and whether the gauge was last drawn red. */
    private readonly stockFlash = new StockFlash();
    /** Stock particles flowing along the leech tethers. */
    private readonly drainParticles = new DrainParticles();
    private readonly multiKillFx = new MultiKillEffects();
    private readonly hitFx = new HitEffects();
    private readonly buttonFx = new ButtonEffects();
    private readonly halfButtonFx = new ButtonEffects();
    private readonly startFx = new StartEffects();
    /** Red hit tint and edge band: over the whole play area, under the HUD. */
    private hitTintGfx: GameObjects.Graphics;
    private hitEdgeGfx: GameObjects.Graphics;
    /**
     * Multi-kill texts, each bound to one counter (by release id) or one result for as long as it shows,
     * so a text is only restyled when its own counter's kill count changes. Freed texts wait in `spareTexts`.
     */
    private readonly counterViews = new Map<number, CounterView>();
    private readonly resultViews = new Map<KillResult, ResultView>();
    private spareTexts: GameObjects.Text[] = [];
    private readonly textLooks = new Map<GameObjects.Text, TextLook>();
    /** Measured metrics per font size, so restyling to a known size needs no canvas scan. */
    private readonly fontMetrics = new Map<number, Types.GameObjects.Text.TextMetrics>();
    /** Camera shake strength as fractions of the view, so both axes move RELEASE_SHAKE_AMPLITUDE px. */
    private readonly shakeIntensity = new PhaserMath.Vector2();
    /** Seconds since the last boss hit / kill; Infinity when nothing is playing. */
    private hitFlashAge = Infinity;
    private defeatAge = Infinity;
    private defeatX = 0;
    private defeatY = 0;
    private finished = false;
    private touchUi = false;
    private buttonX = 0;
    private buttonY = 0;
    private halfButtonX = 0;
    private halfButtonY = 0;
    private readonly touchRoles = new TouchRoles();
    private dragLastX = 0;
    private dragLastY = 0;
    private releaseQueued = false;
    private halfQueued = false;
    /** A release / half-release finger touched since the last update, so its button shows feedback. */
    private touchPressQueued = false;
    private touchHalfPressQueued = false;
    protected readonly input_: WorldInput = { moveX: 0, moveY: 0, dragX: 0, dragY: 0, release: false, half: false };
    private pause = createPause();
    /** Seconds of unpaused play in this run, driving the boss spin. */
    private spinClock = 0;
    /** Veil and texts shown over everything while auto-paused. */
    private pauseLayer: GameObjects.Container;

    /** `key` lets the title's demo scene (a subclass) register under its own name. */
    constructor(key = 'Game') {
        super(key);
    }

    create() {
        const size = computeScreenSize(window.innerWidth, window.innerHeight);
        if (this.scale.width !== size.width || this.scale.height !== size.height) {
            this.scale.setGameSize(size.width, size.height);
        }
        this.cameras.main.setSize(size.width, size.height);

        this.world = new World(size);
        this.startWorld();
        this.finished = false;
        this.touchRoles.clear();
        this.releaseQueued = false;
        this.halfQueued = false;
        this.touchPressQueued = false;
        this.touchHalfPressQueued = false;
        this.lastBoss = null;
        this.lastBossHp = 0;
        this.hitFlashAge = this.defeatAge = Infinity;
        this.defeatX = this.defeatY = 0;
        this.absorbFx.clear();
        this.debrisFx.clear();
        this.releaseFx.clear();
        this.splitFx.clear();
        this.dropFlashes.clear();
        this.pickupFx.clear();
        this.stockFlash.clear();
        this.drainParticles.clear();
        this.multiKillFx.clear();
        this.hitFx.clear();
        this.buttonFx.clear();
        this.halfButtonFx.clear();
        this.startFx.clear();
        // The previous run's texts were destroyed with the scene.
        this.counterViews.clear();
        this.resultViews.clear();
        this.spareTexts = [];
        this.textLooks.clear();
        this.shakeIntensity.set(RELEASE_SHAKE_AMPLITUDE / size.width, RELEASE_SHAKE_AMPLITUDE / size.height);
        this.touchUi = this.sys.game.device.input.touch;
        const buttons = releaseButtons(size);
        this.buttonX = buttons.full.x;
        this.buttonY = buttons.full.y;
        this.halfButtonX = buttons.half.x;
        this.halfButtonY = buttons.half.y;

        this.pause = createPause();
        this.spinClock = 0;

        this.createHud(size.width, size.height);
        this.createPauseLayer(size.width, size.height);
        this.setupControls();
    }

    /** What happens to a new world: the game lets it count down (ready); the title's demo overrides this. */
    protected startWorld(): void {
        // A real run starts in ready.
    }

    /** Keyboard, pointer and pause triggers; the demo has none of them. */
    protected setupControls(): void {
        this.setupKeyboard();
        this.setupPointer();
        bindPauseTriggers(this, this.pause);
    }

    private createPauseLayer(width: number, height: number) {
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: width / 2, y: height / 2 + offsetY, text: content, style: { fontFamily: 'monospace', fontSize, color }
        });
        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: text(PAUSE_TITLE_OFFSET_Y, 'PAUSED', PAUSE_TITLE_SIZE, PAUSE_TITLE_CSS_COLOR),
            hint: text(PAUSE_HINT_OFFSET_Y, 'Tap or press SPACE to resume', PAUSE_HINT_SIZE, PAUSE_HINT_CSS_COLOR)
        });
    }

    private createHud(width: number, height: number) {
        this.gfx = this.add.graphics();
        this.hud = new Hud(this, {
            width,
            height,
            touchUi: this.touchUi,
            buttonX: this.buttonX,
            buttonY: this.buttonY,
            halfButtonX: this.halfButtonX,
            halfButtonY: this.halfButtonY
        });
        this.fxGfx = this.add.graphics().setDepth(5);
        this.createHitLayers(width, height);
        this.popupText = this.add.text(0, 0, '', {
            fontFamily: 'monospace', fontSize: SCORE_POPUP_FONT_SIZE, color: BOSS_CSS_COLOR
        }).setOrigin(0.5).setDepth(5).setVisible(false);
    }

    private setupKeyboard() {
        const K = Input.Keyboard.KeyCodes;
        this.keys = this.input.keyboard!.addKeys({
            up: K.UP, down: K.DOWN, left: K.LEFT, right: K.RIGHT,
            w: K.W, a: K.A, s: K.S, d: K.D, x: K.X, enter: K.ENTER, space: K.SPACE, z: K.Z
        }) as Keys;
        this.gate = new FreshPressGate(); // a restart reuses the Scene
        const noteKey = (event: KeyboardEvent) => this.gate.noteKeyDown(event.keyCode, event.repeat);
        this.input.keyboard!.on('keydown', noteKey);
        this.events.once('shutdown', () => this.input.keyboard?.off('keydown', noteKey));
        // Queue the release on the key's down event rather than polling JustDown in update():
        // a tap shorter than one frame is released before update() runs, and Phaser clears the
        // just-down flag on key up, so polling would drop it.
        // The pause decides: a key taken to resume, or auto-repeat, never releases. (Repeats also reach a new
        // run from a key held on the game-over screen; they arrive during ready, which ignores release anyway.)
        const queueRelease = (_key: Input.Keyboard.Key, event: KeyboardEvent) => {
            if (this.pause.acceptKeyDown(event.keyCode, event.repeat)) this.releaseQueued = true;
        };
        this.keys.x.on('down', queueRelease);
        this.keys.enter.on('down', queueRelease);
        this.keys.space.on('down', queueRelease);
        // Half release: Z is not a resume key, so while paused the pause takes it (and starts nothing).
        this.keys.z.on('down', (_key: Input.Keyboard.Key, event: KeyboardEvent) => {
            if (this.pause.acceptKeyDown(event.keyCode, event.repeat)) this.halfQueued = true;
        });
        // Destroying the keys also removes their listeners.
        this.events.once('shutdown', () => this.input.keyboard?.removeAllKeys(true));
    }

    private setupPointer() {
        // One extra pointer so a second finger can release while the first one drags. Phaser keeps its
        // pointers across scene restarts, so only the missing ones are added.
        const missing = pointersToAdd(this.input.manager.pointersTotal);
        if (missing > 0) this.input.addPointer(missing);
        this.input.on('pointerdown', this.onPointerDown, this);
        this.input.on('pointermove', this.onPointerMove, this);
        this.input.on('pointerup', this.onPointerUp, this);
        this.input.on('pointerupoutside', this.onPointerUp, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onPointerDown, this);
            this.input.off('pointermove', this.onPointerMove, this);
            this.input.off('pointerup', this.onPointerUp, this);
            this.input.off('pointerupoutside', this.onPointerUp, this);
            this.touchRoles.clear();
        });
    }

    private onPointerDown(p: Input.Pointer) {
        const role = this.touchRoles.down(p.id, p.x, p.y, {
            paused: !this.pause.acceptPointerDown(), // a resume tap neither releases nor drags
            touchUi: this.touchUi,
            buttonX: this.buttonX,
            buttonY: this.buttonY,
            halfButtonX: this.halfButtonX,
            halfButtonY: this.halfButtonY
        });
        if (role === 'release') {
            this.releaseQueued = true;
            this.touchPressQueued = true;
        } else if (role === 'half') {
            this.halfQueued = true;
            this.touchHalfPressQueued = true;
        } else if (role === 'drag') {
            this.dragLastX = p.x;
            this.dragLastY = p.y;
        }
    }

    private onPointerMove(p: Input.Pointer) {
        if (this.touchRoles.roleOf(p.id) !== 'drag') return;
        this.input_.dragX += p.x - this.dragLastX;
        this.input_.dragY += p.y - this.dragLastY;
        this.dragLastX = p.x;
        this.dragLastY = p.y;
    }

    private onPointerUp(p: Input.Pointer) {
        this.touchRoles.up(p.id);
    }

    update(_time: number, delta: number) {
        const dt = this.pause.frame(delta);
        this.syncPauseLayer();
        if (this.pause.isPaused) return; // time stands still; the last frame stays on screen
        this.spinClock += dt;
        this.hud.tick(dt);
        this.trackButton(dt);
        this.readInput();
        if (this.input_.moveX !== 0 || this.input_.moveY !== 0 || this.input_.dragX !== 0 || this.input_.dragY !== 0) {
            this.hud.noteMoved();
        }
        this.world.step(dt, this.input_);
        if (this.world.releases.length > 0) this.hud.noteReleased();
        this.input_.dragX = 0;
        this.input_.dragY = 0;
        this.trackBoss(dt);
        this.absorbFx.update(dt, this.world.absorbed, this.world.phase === 'playing', this.world.fieldRadius);
        this.pickupFx.update(dt, this.world.pickups, this.world.phase === 'playing');
        this.debrisFx.update(dt, this.world.defeated);
        this.releaseFx.update(dt, this.world.releases);
        this.splitFx.update(dt, this.world.splits);
        this.dropFlashes.update(dt, this.world.carrierDrops);
        this.stockFlash.update(dt, this.world.stockDrained);
        const w = this.world;
        this.drainParticles.update(dt, w.player.x, w.player.y, w.enemies, w.phase === 'playing', w.drainableStock);
        this.multiKillFx.update(dt, this.world.killUpdates, this.world.settlements);
        this.hitFx.update(dt, this.world.hits);
        this.startFx.update(dt, this.world.phase, this.world.phaseTime, this.world.player.x, this.world.player.y);
        if (startsShake(this.world.releases)) {
            // force: a new full release restarts the shake instead of being ignored.
            this.cameras.main.shake(RELEASE_SHAKE_DURATION * 1000, this.shakeIntensity, true);
        }
        this.draw();
        this.drawBossEffects();
        this.drawMultiKills();
        this.drawHitFlash();
        this.drawHudLayer();
        if (this.world.phase === 'over' && !this.finished) {
            this.finished = true;
            this.onWorldOver();
        }
    }

    /** The HUD and the countdown text; the demo draws neither. */
    protected drawHudLayer(): void {
        if (import.meta.env.DEV) {
            // QA only: a read-only view of the run (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Game',
                phase: this.world.phase,
                phaseTime: this.world.phaseTime,
                score: this.world.score,
                lives: this.world.player.lives,
                // QA may set up a state by hand (elapsed time, stock, lives); never part of the production bundle.
                world: this.world
            };
        }
        this.hud.draw(this.world, this.startFx.goAge, this.buttonFx, this.halfButtonFx, this.stockFlash);
    }

    /** The run ended: show the result. A copy of the breakdown, so the game-over screen never shares state with this run's world. */
    protected onWorldOver(): void {
        this.scene.start('GameOver', { score: this.world.score, breakdown: normalizeBreakdown(this.world.breakdown) });
    }

    /** Shows the pause layer while paused; when the pause begins, drops the input in flight. */
    private syncPauseLayer() {
        this.pauseLayer.setVisible(this.pause.isPaused);
        // The boss announcement, countdown and "GO!" sit where "PAUSED" goes; hide them until play resumes.
        this.hud.setCenterVisible(!this.pause.isPaused);
        if (this.pause.isPaused) this.hud.hideStartText();
        if (!this.pause.pausedThisFrame) return;
        this.touchRoles.suspendDrag();
        this.world.dropDragTarget();
        this.releaseQueued = false;
        this.halfQueued = false;
        this.touchPressQueued = false;
        this.touchHalfPressQueued = false;
        this.input_.dragX = this.input_.dragY = 0;
        this.input.keyboard?.resetKeys();
        this.gate.requireFreshPress();
        // Cut a running release shake so the veil doesn't sit on a shifted view.
        this.cameras.main.shakeEffect.reset();
    }

    /** Starts each button's feedback for its finger, judged from the phase and stock before this frame's step. */
    private trackButton(dt: number) {
        const press = this.touchPressQueued ? buttonPressKind(this.world.phase, this.world.stock) : null;
        this.touchPressQueued = false;
        this.buttonFx.update(dt, press);
        // A full release queued in the same frame takes the whole stock, so the half release fires nothing.
        const halfPress = this.touchHalfPressQueued
            ? buttonPressKind(this.world.phase, this.world.stock, this.releaseQueued)
            : null;
        this.touchHalfPressQueued = false;
        this.halfButtonFx.update(dt, halfPress);
    }

    /** Writes this frame's input into input_ (the demo's bot does it instead of the keys). */
    protected readInput(): void {
        this.readKeys();
    }

    private readKeys() {
        const k = this.keys;
        const i = this.input_;
        const held = (key: Input.Keyboard.Key) => this.gate.isHeld(key);
        i.moveX = (held(k.right) || held(k.d) ? 1 : 0) - (held(k.left) || held(k.a) ? 1 : 0);
        i.moveY = (held(k.down) || held(k.s) ? 1 : 0) - (held(k.up) || held(k.w) ? 1 : 0);
        i.release = this.releaseQueued;
        this.releaseQueued = false;
        i.half = this.halfQueued;
        this.halfQueued = false;
    }

    /** Starts the boss's hit flash or defeat effect for whatever happened to it this frame. */
    private trackBoss(dt: number) {
        this.hitFlashAge += dt;
        this.defeatAge += dt;
        const boss = this.world.boss;
        const last = this.lastBoss;
        const event = bossEvent(last, this.lastBossHp, boss);
        if (event === 'defeat' && last) {
            this.defeatAge = 0;
            this.defeatX = last.x;
            this.defeatY = last.y;
            this.popupText.setText(`+${bossScore(last)}`);
        } else if (event === 'hit') {
            this.hitFlashAge = 0;
        }
        this.lastBoss = boss;
        this.lastBossHp = boss ? boss.hp : 0;
    }

    /** Defeat rings and the score popup: above the player, below the HUD. */
    private drawBossEffects() {
        const g = this.fxGfx;
        g.clear();
        for (let i = 0; i < 2; i++) {
            const p = defeatRingProgress(this.defeatAge, i);
            if (p < 0) continue;
            g.lineStyle(DEFEAT_RING_LINE, COLORS.boss, fadeAlpha(p));
            g.strokeCircle(this.defeatX, this.defeatY, defeatRingRadius(p));
        }
        const p = scorePopupProgress(this.defeatAge);
        this.popupText.setVisible(p >= 0);
        if (p >= 0) this.popupText.setPosition(this.defeatX, this.defeatY - scorePopupRise(p)).setAlpha(fadeAlpha(p));
    }

    private draw() {
        const g = this.gfx;
        const w = this.world;
        g.clear();

        // Back to front: enemy bullets, enemies, release bullets, player.
        g.fillStyle(COLORS.enemyBullet, 1);
        for (const b of w.enemyBullets) g.fillCircle(b.x, b.y, ENEMY_BULLET_RADIUS);

        // Carriers go over every other enemy: their drops start at the hull centre and would hide the mark.
        if (w.phase === 'playing') previewKills(w, this.previewHits, this.previewScratch);
        else this.previewHits.length = 0;
        for (const e of w.enemies) {
            if (e.kind === 'carrier') continue;
            drawEnemy(g, e, w.elapsed, this.dropFlashes, this.spinClock, this.hitFlashAge);
            drawPreviewRing(g, e, this.previewHits);
        }
        if (w.carrier) {
            drawEnemy(g, w.carrier, w.elapsed, this.dropFlashes, this.spinClock, this.hitFlashAge);
            drawPreviewRing(g, w.carrier, this.previewHits);
        }
        this.drawDebris();
        this.drawSplitRings();
        this.drawTethers();

        g.fillStyle(COLORS.releaseBullet, 1);
        for (const b of w.releaseBullets) g.fillCircle(b.x, b.y, RELEASE_RADIUS);
        this.drawReleaseRings();
        this.drawItems();
        this.drawStartRings();

        this.drawPlayer();
        this.drawHitRing();
    }

    /**
     * A line from each leech inside the drain range to the player, thicker the harder it drains; only while
     * playing. The stock particles flowing along the tethers go right after, in front of the lines.
     */
    private drawTethers() {
        const w = this.world;
        const p = w.player;
        if (w.phase === 'playing') {
            for (const e of w.enemies) {
                if (e.kind !== 'leech' || e.removed) continue;
                const d = Math.hypot(e.x - p.x, e.y - p.y);
                if (!hasTether(d)) continue;
                this.gfx.lineStyle(tetherWidth(leechDrainRate(d)), COLORS.leech, LEECH_TETHER_ALPHA);
                this.gfx.lineBetween(e.x, e.y, p.x, p.y);
            }
        }
        this.gfx.fillStyle(COLORS.leechParticle, 1);
        for (const s of this.drainParticles.particles) {
            this.gfx.fillCircle(particleCoord(p.x, s.endX, s.age), particleCoord(p.y, s.endY, s.age), LEECH_PARTICLE_RADIUS);
        }
    }

    /** Red ring where the player was hit: right after the player (or its explosion). */
    private drawHitRing() {
        const fx = this.hitFx;
        const p = hitRingProgress(fx.age);
        if (p < 0) return;
        this.gfx.lineStyle(HIT_RING_WIDTH, COLORS.enemyBullet, hitRingAlpha(p));
        this.gfx.strokeCircle(fx.x, fx.y, hitRingRadius(p));
    }

    /**
     * Red tint and edge band: both drawn once when the run starts (see createHitLayers) and faded as a
     * whole here, so a hit costs no redrawing.
     */
    private drawHitFlash() {
        const age = this.hitFx.age;
        const tint = hitTintAlpha(age);
        this.hitTintGfx.setAlpha(tint).setVisible(tint > 0);
        const edge = hitEdgeFade(age);
        this.hitEdgeGfx.setAlpha(edge).setVisible(edge > 0);
    }

    /** Paints the hit tint (full strength, faded by layer alpha) and the edge band for this run's screen size. */
    private createHitLayers(width: number, height: number) {
        const pad = RELEASE_SHAKE_AMPLITUDE;
        this.hitTintGfx = this.add.graphics().setDepth(HIT_LAYER_DEPTH).setVisible(false);
        this.hitTintGfx.fillStyle(COLORS.enemyBullet, 1);
        this.hitTintGfx.fillRect(-pad, -pad, width + pad * 2, height + pad * 2);
        this.hitEdgeGfx = this.add.graphics().setDepth(HIT_LAYER_DEPTH).setVisible(false);
        for (const r of edgeFrames(width, height, pad)) {
            this.hitEdgeGfx.fillStyle(COLORS.enemyBullet, r.alpha);
            this.hitEdgeGfx.fillRect(r.x, r.y, r.w, r.h);
        }
    }

    /** Debris of enemies release bullets killed: over the enemies, under the release bullets. */
    private drawDebris() {
        const g = this.gfx;
        // Finished bursts are dropped in DebrisEffects.update, so every burst here is showing.
        for (const b of this.debrisFx.bursts) {
            const p = debrisProgress(b.age);
            const r = debrisRadius(p);
            g.fillStyle(DEBRIS_COLORS[b.kind], 1);
            for (let i = 0; i < DEBRIS_COUNT; i++) g.fillCircle(debrisPieceX(b, i, p), debrisPieceY(b, i, p), r);
        }
    }

    /** Rings where splitters split: over the debris, under the release bullets. */
    private drawSplitRings() {
        const g = this.gfx;
        // Finished rings are dropped in SplitEffects.update, so every ring here is showing.
        for (const r of this.splitFx.rings) {
            const p = splitRingProgress(r.age);
            g.lineStyle(SPLIT_RING_WIDTH, COLORS.splitter, fadeAlpha(p));
            g.strokeCircle(r.x, r.y, splitRingRadius(p));
        }
    }

    /** Shockwave rings where releases fired: over the release bullets, under the player. */
    private drawReleaseRings() {
        const g = this.gfx;
        // Finished rings are dropped in ReleaseEffects.update, so every ring here is showing.
        for (const r of this.releaseFx.rings) {
            const p = releaseRingProgress(r.age);
            g.lineStyle(releaseRingWidth(r.count), COLORS.releaseBullet, fadeAlpha(p));
            g.strokeCircle(r.x, r.y, releaseRingRadius(r.count, p));
        }
    }

    /** The carriers' reward items (diamonds in their kind's colour): over the release rings, under the player. Two triangles, so no allocation. */
    private drawItems() {
        const g = this.gfx;
        const r = POWERUP_ITEM_RADIUS;
        for (const item of this.world.items) {
            g.fillStyle(powerupColor(item.kind), 1);
            g.fillTriangle(item.x, item.y - r, item.x + r, item.y, item.x - r, item.y);
            g.fillTriangle(item.x, item.y + r, item.x + r, item.y, item.x - r, item.y);
        }
    }

    /** Rings from the player at each countdown digit and the big one at the start: the release rings' layer. */
    protected drawStartRings() {
        const g = this.gfx;
        for (const r of this.startFx.rings) {
            const p = startRingProgress(r.age);
            if (p < 0) continue;
            g.lineStyle(startRingWidth(r.big), COLORS.field, fadeAlpha(p));
            g.strokeCircle(r.x, r.y, startRingRadius(r.big, p));
        }
    }

    /** Multi-kill counters and "+points" results: over the player, under the HUD (the boss popup's layer). */
    private drawMultiKills() {
        const fx = this.multiKillFx;
        const top = topLimit(this.world.boss !== null);
        // New results start where their counter was last drawn, so place them before dropping those counters.
        for (const r of fx.results) if (!this.resultViews.has(r)) this.resultViews.set(r, this.startResult(r, top));
        for (const [id, view] of this.counterViews) {
            if (!hasCounter(fx.counters, id)) this.freeText(view.text, () => this.counterViews.delete(id));
        }
        for (const [r, view] of this.resultViews) {
            if (!fx.results.includes(r)) this.freeText(view.text, () => this.resultViews.delete(r));
        }
        for (const c of fx.counters) this.drawCounter(c, top);
        for (const r of fx.results) {
            const view = this.resultViews.get(r);
            if (!view) continue;
            const p = resultProgress(r.age);
            view.text.setPosition(view.x, view.y - resultRise(p)).setAlpha(fadeAlpha(p)).setVisible(true);
        }
    }

    private drawCounter(c: KillCounter, top: number) {
        let view = this.counterViews.get(c.id);
        if (!view) {
            view = { text: this.takeText(), kills: 0, x: 0, y: 0 };
            this.counterViews.set(c.id, view);
        }
        const t = view.text;
        if (view.kills !== c.kills) {
            view.kills = c.kills;
            this.setLook(t, counterLabel(c.kills), counterFontSize(c.kills), multiKillColor(c.kills));
        }
        counterCenter(c.x, c.y, t.width, t.height, this.world.screen, top, view);
        t.setPosition(view.x, view.y).setScale(popScale(c.age)).setAlpha(1).setVisible(true);
    }

    /** A result's view: its counter's last drawn spot (measured now if the counter never showed), fitted to the result. */
    private startResult(r: KillResult, top: number): ResultView {
        const size = this.world.screen;
        const counter = this.counterViews.get(r.id);
        const t = this.takeText();
        let at: { x: number; y: number };
        if (counter && reusesCounterSpot(counter.kills, r.kills)) {
            at = { x: counter.x, y: counter.y };
        } else {
            this.setLook(t, counterLabel(r.kills), counterFontSize(r.kills), multiKillColor(r.kills));
            at = counterCenter(r.x, r.y, t.width, t.height, size, top);
        }
        this.setLook(t, resultLabel(r.score), resultFontSize(r.kills), multiKillColor(r.kills));
        t.setScale(1);
        const start = resultStart(at, r.lastIsBoss, t.width, t.height, size, top);
        return { text: t, x: start.x, y: start.y };
    }

    private takeText(): GameObjects.Text {
        return this.spareTexts.pop() ?? this.add.text(0, 0, '', {
            fontFamily: 'monospace', fontSize: MULTIKILL_FONT_BASE, color: TEXT_CSS_COLOR, stroke: '#000000', strokeThickness: 4
        }).setOrigin(0.5).setDepth(5).setVisible(false);
    }

    private freeText(t: GameObjects.Text, unbind: () => void) {
        t.setVisible(false);
        this.spareTexts.push(t);
        unbind();
    }

    /**
     * Restyles a text only when its content, size or colour changes. Sizes already measured reuse their
     * metrics, so a change costs a single re-render (setText); a size seen for the first time measures once.
     */
    private setLook(t: GameObjects.Text, text: string, fontSize: number, color: number) {
        const look = this.textLooks.get(t);
        if (look && look.text === text && look.fontSize === fontSize && look.color === color) return;
        const metrics = this.fontMetrics.get(fontSize);
        const style = t.style;
        style.setStyle({ fontSize: `${fontSize}px`, color: cssColor(color), ...(metrics ? { metrics } : {}) }, false);
        if (!metrics) {
            style.update(true);
            this.fontMetrics.set(fontSize, style.getTextMetrics());
        }
        if (t.text !== text) t.setText(text);
        else if (metrics) t.updateText();
        if (look) {
            look.text = text;
            look.fontSize = fontSize;
            look.color = color;
        } else {
            this.textLooks.set(t, { text, fontSize, color });
        }
    }

    private drawPlayer() {
        const g = this.gfx;
        const w = this.world;
        const p = w.player;
        if (w.phase === 'ending' || w.phase === 'over') {
            const t = Math.min(w.phaseTime / ENDING_DURATION, 1);
            g.fillStyle(COLORS.explosion, 1 - t);
            g.fillCircle(p.x, p.y, PLAYER_RADIUS + t * 80);
            return;
        }
        if (w.phase === 'ready') {
            // Charging up: the field grows around the player before it starts absorbing (looks only).
            const radius = chargeRadius(w.phaseTime);
            if (radius > 0) this.drawFieldCircle(p.x, p.y, radius, FIELD_FILL_REST_ALPHA, FIELD_EDGE_WIDTH, FIELD_EDGE_ALPHA);
        }
        if (w.phase === 'playing') {
            // The field glows brighter as the stock fills up.
            const fx = this.absorbFx;
            // Leeches drawing on the stock pull the field's colour toward theirs.
            const color = lerpColor(COLORS.field, COLORS.leech, fieldTint(w.drainRate));
            // While boosted the edge is the kind's colour (blinking at the end) and the leeches' tint only reaches the fill.
            const edgeColor = w.powerupElapsed === null ? color
                : (edgeShowsBoost(w.powerupElapsed) ? powerupColor(w.powerupKind) : COLORS.field);
            this.drawFieldCircle(
                p.x, p.y, w.fieldRadius, FIELD_FILL_REST_ALPHA + FIELD_FILL_STOCK_ALPHA * (w.stock / STOCK_MAX),
                edgeWidth(fx.pulseAge), edgeAlpha(fx.pulseAge), color, edgeColor
            );
            const ring = absorbRingProgress(fx.ringAge);
            if (ring >= 0) {
                g.lineStyle(ABSORB_RING_WIDTH, COLORS.field, fadeAlpha(ring));
                g.strokeCircle(p.x, p.y, absorbRingRadius(ring, fx.ringBase));
            }
            const pickup = pickupRingProgress(this.pickupFx.ringAge);
            if (pickup >= 0) {
                g.lineStyle(POWERUP_PICKUP_RING_WIDTH, powerupColor(this.pickupFx.ringKind), fadeAlpha(pickup));
                g.strokeCircle(p.x, p.y, pickupRingRadius(pickup));
            }
            this.drawSucks();
        }
        const blinkOff = p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0;
        if (!blinkOff) {
            g.fillStyle(COLORS.player, 1);
            g.fillCircle(p.x, p.y, PLAYER_RADIUS);
        }
    }

    /** The absorb field: a translucent disc with its outline, the same look while readying and playing. */
    private drawFieldCircle(
        x: number, y: number, radius: number, fillAlpha: number, edgeWidthPx: number, edgeAlphaValue: number,
        color: number = COLORS.field, edgeColor: number = color
    ) {
        const g = this.gfx;
        g.fillStyle(color, fillAlpha);
        g.fillCircle(x, y, radius);
        g.lineStyle(edgeWidthPx, edgeColor, edgeAlphaValue);
        g.strokeCircle(x, y, radius);
    }

    /** Absorbed bullets being pulled into the player: every afterimage first, then the bullets in front. */
    private drawSucks() {
        const sucks = this.absorbFx.sucks;
        for (let k = ABSORB_TRAIL_COUNT; k >= 1; k--) {
            for (const s of sucks) this.drawSuckAt(s, trailProgress(s.age, k), trailAlpha(k));
        }
        for (const s of sucks) this.drawSuckAt(s, suckProgress(s.age), 1);
    }

    private drawSuckAt(s: Suck, progress: number, alpha: number) {
        if (progress < 0) return;
        const p = this.world.player;
        this.gfx.fillStyle(lerpColor(COLORS.enemyBullet, COLORS.field, progress), alpha);
        this.gfx.fillCircle(suckCoord(s.x, p.x, progress), suckCoord(s.y, p.y, progress), suckRadius(progress));
    }
}
