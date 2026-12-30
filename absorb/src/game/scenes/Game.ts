import { GameObjects, Input, Math as PhaserMath, Scene, type Types } from 'phaser';
import {
    AbsorbEffects, absorbRingProgress, absorbRingRadius, edgeAlpha, edgeWidth, lerpColor, suckCoord, suckProgress,
    suckRadius, trailAlpha, trailProgress, type Suck
} from '../logic/absorbFx';
import { bossScore } from '../logic/boss';
import {
    ButtonEffects, buttonColor, buttonFillAlpha, buttonPressKind, buttonRadius, buttonStrokeAlpha
} from '../logic/buttonFx';
import {
    ABSORB_RING_WIDTH, ABSORB_TRAIL_COUNT, ARMORED_SHIELD_GAP, ARMORED_SHIELD_HALF_ANGLE, ARMORED_SHIELD_WIDTH, BOSS_BAR_HEIGHT, BOSS_BAR_WIDTH_RATIO, BOSS_HIT_FLASH_WIDTH, BOSS_LABEL_SIZE,
    CHAIN_BAR_W, CHAIN_FONT, CHAIN_TEXT_TOP, CHAIN_X, DEBRIS_COUNT, ENDING_DURATION,
    BUTTON_RADIUS, ENEMY_BULLET_RADIUS, FIELD_EDGE_ALPHA, FIELD_EDGE_WIDTH, GRUNT_WARN, GUIDE_ARROW_RADIUS,
    GUIDE_RING_MAX, GUIDE_RING_MIN, HUD_HEIGHT, PLAYER_RADIUS, RELEASE_RADIUS,
    HIT_RING_WIDTH, MULTIKILL_FONT_BASE, PAUSE_DIM_ALPHA, RELEASE_SHAKE_AMPLITUDE, RELEASE_SHAKE_DURATION, SPLIT_RING_WIDTH,
    LEECH_PARTICLE_RADIUS, LEECH_TETHER_ALPHA, POWERUP_COLOR, POWERUP_ITEM_RADIUS, POWERUP_PICKUP_RING_WIDTH, PREVIEW_RING_ALPHA, PREVIEW_RING_COLOR, PREVIEW_RING_WIDTH, SPLITTER_CHILD_OUTLINE_ALPHA, SPLITTER_CHILD_OUTLINE_WIDTH, STOCK_MAX, type DefeatKind
} from '../logic/constants';
import { chainBarFraction, chainColor, chainLabel, chainLayout, chainVisible } from '../logic/chain';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { FreshPressGate } from 'input';
import { createPause } from '../logic/pause';
import {
    StartEffects, chargeRadius, digitAlpha, digitLabel, digitScale, digitTime, goAlpha, goProgress, goScale, hudAlpha,
    startRingProgress, startRingRadius, startRingWidth
} from '../logic/startFx';
import { SplitEffects, childFlashesWhite, splitRingProgress, splitRingRadius } from '../logic/splitFx';
import { DropFlashes } from '../logic/carrierFx';
import { previewKills, previewRingRadius } from '../logic/previewFx';
import { PickupEffects, edgeIsGold, pickupRingProgress, pickupRingRadius } from '../logic/powerup';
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
import { guidePulse, startGuideKind } from '../logic/startGuide';
import {
    announceAlpha, bossEvent, defeatRingProgress, defeatRingRadius, fadeAlpha, hitFlashVisible, scorePopupProgress,
    scorePopupRise
} from '../logic/effects';
import { heavyPhase, type Enemy } from '../logic/enemy';
import { TouchRoles, pointersToAdd } from '../logic/touchRoles';
import { releaseButtons } from '../logic/buttons';
import { computeScreenSize } from '../logic/screen';
import { World, type Input as WorldInput } from '../logic/world';
import { KIND_COLORS, cssColor } from './colors';
import { normalizeBreakdown } from '../logic/breakdown';

const COLORS = {
    player: 0xffffff,
    text: 0xffffff,
    field: 0x4dd0e1,
    enemyBullet: 0xff5252,
    releaseBullet: 0x80ffea,
    ...KIND_COLORS,
    bossCore: 0x5d4037,
    warn: 0xffffff,
    gaugeBack: 0x263238,
    gaugeFill: 0x4dd0e1,
    explosion: 0xffcc80,
    /** The armored enemy's shield. */
    shield: 0xeceff1,
    /** The carrier's reward item, the boosted field's edge and the pickup ring. */
    powerup: POWERUP_COLOR,
    childOutline: 0xffffff,
    leechEye: 0x1a0f4d,
    /** The stock particles along a leech's tether: lighter than the leech body. */
    leechParticle: 0xe1bee7,
    gaugeDrained: 0xff5252
};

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

const GAUGE_WIDTH = 160;
const GAUGE_HEIGHT = 14;
const GAUGE_RIGHT_MARGIN = 20;
const GAUGE_Y = 22;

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

const TEXT_CSS_COLOR = cssColor(COLORS.text);
const FIELD_CSS_COLOR = cssColor(COLORS.field);
const BOSS_CSS_COLOR = cssColor(COLORS.boss);
const DEFEAT_RING_LINE = 6;
/** Carrier hexagon: half-height relative to its half-width (the hit radius), and the cargo mark's radius within it. */
const CARRIER_HEIGHT_RATIO = 0.55;
/** HP pip spacing; the carrier's 12 pips are packed a little tighter to stay within its hull width. */
const PIP_PITCH = 6;
const CARRIER_PIP_PITCH = 5;
/** Half-width of the carrier's flat top and bottom edges relative to its half-width. */
const CARRIER_TOP_RATIO = 0.5;
const CARRIER_MARK_RATIO = 0.6;
/** Half-width of the splitter diamond relative to its (vertical) half-height, the hit radius. */
const DIAMOND_WIDTH_RATIO = 0.8;
/** Armored pentagon: half-width, shoulder height and bottom height relative to the hit radius. */
const ARMORED_WIDTH_RATIO = 0.87;
const ARMORED_SHOULDER_RATIO = 0.3;
const ARMORED_BOTTOM_RATIO = 0.5;
/** Leech ellipse: half-height relative to its half-width (the hit radius), and the eye's radius within it. */
const LEECH_HEIGHT_RATIO = 0.7;
const LEECH_EYE_RATIO = 0.35;
const SCORE_POPUP_FONT_SIZE = 32;
/** The first-operation guide sits over the play area and under the HUD; its keyboard keycap text size. */
const GUIDE_DEPTH = 9;
const GUIDE_KEY_FONT_SIZE = 30;
const GUIDE_KEY_HALF_W = 78;
const GUIDE_KEY_HALF_H = 26;
const GUIDE_KEY_OFFSET_Y = 74;
/** The full release button's burst icon: eight rays from BURST_ICON_INNER to BURST_ICON_OUTER, this wide. */
const BURST_ICON_RAYS = 8;
const BURST_ICON_INNER = 12;
const BURST_ICON_OUTER = 26;
const BURST_ICON_WIDTH = 4;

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
    private hudGfx: GameObjects.Graphics;
    private scoreText: GameObjects.Text;
    private livesText: GameObjects.Text;
    private stockText: GameObjects.Text;
    private centerText: GameObjects.Text;
    private halfButtonText: GameObjects.Text | null;
    /** The first-operation guide (docs/spec/effects.md): its graphics, text and latched player progress. */
    private guideGfx: GameObjects.Graphics;
    private guideText: GameObjects.Text;
    private guideMoved = false;
    private guideReleased = false;
    private guideClock = 0;
    private bossGfx: GameObjects.Graphics;
    private chainGfx: GameObjects.Graphics;
    private chainText: GameObjects.Text;
    /** The chain level the text shows, and whether the boss offset was applied; -1 while hidden. */
    private shownChain = -1;
    private shownChainBoss = false;
    private bossLabel: GameObjects.Text;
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
    private shownStockRed = false;
    /** Stock particles flowing along the leech tethers. */
    private readonly drainParticles = new DrainParticles();
    private readonly multiKillFx = new MultiKillEffects();
    private readonly hitFx = new HitEffects();
    private readonly buttonFx = new ButtonEffects();
    private readonly halfButtonFx = new ButtonEffects();
    private readonly startFx = new StartEffects();
    /** Countdown digits and "GO!": behind everything in the play area, so the player and its field stay in front. */
    private startText: GameObjects.Text;
    /** HUD opacity as last applied, so the fade-in only touches the objects while it changes. */
    private shownHudAlpha = -1;
    /** Whether the last frame drew each button mid-feedback, so the frame it ends is redrawn once more. */
    private buttonFxShown = false;
    private halfButtonFxShown = false;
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
    private shownScore = -1;
    private shownLives = -1;
    private shownStock = -1;
    private shownBossHp = -1;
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
        this.shownScore = this.shownLives = this.shownStock = this.shownBossHp = -1;
        this.shownChain = -1;
        this.shownChainBoss = false;
        this.guideMoved = false;
        this.guideReleased = false;
        this.guideClock = 0;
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
        this.shownStockRed = false;
        this.multiKillFx.clear();
        this.hitFx.clear();
        this.buttonFx.clear();
        this.buttonFxShown = false;
        this.halfButtonFx.clear();
        this.halfButtonFxShown = false;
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
        this.hudGfx = this.add.graphics().setDepth(10);
        const style = { fontFamily: 'monospace', fontSize: 22, color: TEXT_CSS_COLOR };
        this.scoreText = this.add.text(20, 16, '', style).setDepth(10);
        this.livesText = this.add.text(width / 2, 16, '', style).setOrigin(0.5, 0).setDepth(10);
        this.stockText = this.add.text(this.gaugeX() - 10, 16, '', style).setOrigin(1, 0).setDepth(10);
        this.centerText = this.add.text(width / 2, height / 2, '', {
            fontFamily: 'monospace', fontSize: 96, color: TEXT_CSS_COLOR
        }).setOrigin(0.5).setDepth(10);
        this.halfButtonText = this.touchUi
            ? this.add.text(this.halfButtonX, this.halfButtonY, '½', { fontFamily: 'monospace', fontSize: 28, color: TEXT_CSS_COLOR })
                .setOrigin(0.5).setDepth(11)
            : null;
        this.guideGfx = this.add.graphics().setDepth(GUIDE_DEPTH).setVisible(false);
        this.guideText = this.add.text(0, 0, '', {
            fontFamily: 'monospace', fontSize: GUIDE_KEY_FONT_SIZE, color: TEXT_CSS_COLOR
        }).setOrigin(0.5).setDepth(GUIDE_DEPTH).setVisible(false);
        this.startText = this.add.text(width / 2, height / 2, '', {
            fontFamily: 'monospace', fontSize: 96, color: TEXT_CSS_COLOR
        // Twice the resolution, so the digits stay sharp while they pop in at 1.6x.
        }).setOrigin(0.5).setResolution(2).setDepth(-1).setVisible(false);
        this.chainGfx = this.add.graphics().setDepth(10);
        this.chainText = this.add.text(CHAIN_X, CHAIN_TEXT_TOP, '', {
            fontFamily: 'monospace', fontSize: CHAIN_FONT, color: TEXT_CSS_COLOR
        }).setDepth(10).setVisible(false);
        this.bossGfx = this.add.graphics().setDepth(10);
        this.bossLabel = this.add.text(this.bossBarX() - 8, HUD_HEIGHT + BOSS_BAR_HEIGHT / 2, 'BOSS', {
            fontFamily: 'monospace', fontSize: BOSS_LABEL_SIZE, color: BOSS_CSS_COLOR
        }).setOrigin(1, 0.5).setDepth(10).setVisible(false);
        this.fxGfx = this.add.graphics().setDepth(5);
        this.createHitLayers(width, height);
        this.popupText = this.add.text(0, 0, '', {
            fontFamily: 'monospace', fontSize: SCORE_POPUP_FONT_SIZE, color: BOSS_CSS_COLOR
        }).setOrigin(0.5).setDepth(5).setVisible(false);
        // The HUD fades in during ready; start from invisible so the first frame never shows it whole.
        this.shownHudAlpha = -1;
        this.applyHudAlpha(0);
    }

    private bossBarX(): number {
        return (this.world.screen.width * (1 - BOSS_BAR_WIDTH_RATIO)) / 2;
    }

    private gaugeX(): number {
        return this.world.screen.width - GAUGE_WIDTH - GAUGE_RIGHT_MARGIN;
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
        this.guideClock += dt;
        this.trackButton(dt);
        this.readInput();
        if (this.input_.moveX !== 0 || this.input_.moveY !== 0 || this.input_.dragX !== 0 || this.input_.dragY !== 0) {
            this.guideMoved = true;
        }
        this.world.step(dt, this.input_);
        if (this.world.releases.length > 0) this.guideReleased = true;
        this.input_.dragX = 0;
        this.input_.dragY = 0;
        this.trackBoss(dt);
        this.absorbFx.update(dt, this.world.absorbed, this.world.phase === 'playing', this.world.fieldRadius);
        this.pickupFx.update(dt, this.world.pickups.length, this.world.phase === 'playing');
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
        this.drawHud();
        this.drawStartText();
        this.drawGuide();
    }

    /** The first-operation guide: pulsing move arrows, then a release cue, drawn only by the real Game. */
    private drawGuide(): void {
        const kind = startGuideKind(this.world.phase, this.guideMoved, this.guideReleased, this.world.stock);
        const g = this.guideGfx;
        g.clear();
        this.guideText.setVisible(false);
        g.setVisible(kind !== 'none');
        if (kind === 'none') return;
        const pulse = guidePulse(this.guideClock);
        const alpha = 0.45 + 0.55 * pulse;
        const p = this.world.player;
        if (kind === 'move') {
            g.lineStyle(4, COLORS.field, alpha);
            g.strokeCircle(p.x, p.y, GUIDE_RING_MIN + (GUIDE_RING_MAX - GUIDE_RING_MIN) * pulse);
            g.fillStyle(COLORS.warn, alpha);
            const dirs: readonly (readonly [number, number])[] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
            for (const [dx, dy] of dirs) {
                const bx = p.x + dx * GUIDE_ARROW_RADIUS;
                const by = p.y + dy * GUIDE_ARROW_RADIUS;
                const px = -dy * 9;
                const py = dx * 9;
                g.fillTriangle(bx + dx * 12, by + dy * 12, bx + px, by + py, bx - px, by - py);
            }
            return;
        }
        if (this.touchUi) {
            g.lineStyle(6, COLORS.releaseBullet, alpha);
            g.strokeCircle(this.buttonX, this.buttonY, BUTTON_RADIUS + 10 + pulse * 14);
            return;
        }
        const width = this.world.screen.width;
        const x = Math.min(Math.max(p.x, GUIDE_KEY_HALF_W + 8), width - GUIDE_KEY_HALF_W - 8);
        const y = Math.max(p.y - GUIDE_KEY_OFFSET_Y, HUD_HEIGHT + GUIDE_KEY_HALF_H + 8);
        g.fillStyle(0x263238, 0.85);
        g.fillRoundedRect(x - GUIDE_KEY_HALF_W, y - GUIDE_KEY_HALF_H, GUIDE_KEY_HALF_W * 2, GUIDE_KEY_HALF_H * 2, 10);
        g.lineStyle(3, 0xffffff, alpha);
        g.strokeRoundedRect(x - GUIDE_KEY_HALF_W, y - GUIDE_KEY_HALF_H, GUIDE_KEY_HALF_W * 2, GUIDE_KEY_HALF_H * 2, 10);
        this.guideText.setText('SPACE').setPosition(x, y).setAlpha(alpha).setVisible(true);
    }

    /** The run ended: show the result. A copy of the breakdown, so the game-over screen never shares state with this run's world. */
    protected onWorldOver(): void {
        this.scene.start('GameOver', { score: this.world.score, breakdown: normalizeBreakdown(this.world.breakdown) });
    }

    /** Shows the pause layer while paused; when the pause begins, drops the input in flight. */
    private syncPauseLayer() {
        this.pauseLayer.setVisible(this.pause.isPaused);
        // The boss announcement, countdown and "GO!" sit where "PAUSED" goes; hide them until play resumes.
        this.centerText.setVisible(!this.pause.isPaused);
        if (this.pause.isPaused) this.startText.setVisible(false);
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
            this.drawEnemy(e);
            this.drawPreviewRing(e);
        }
        if (w.carrier) {
            this.drawEnemy(w.carrier);
            this.drawPreviewRing(w.carrier);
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

    /** The carriers' reward items (gold diamonds): over the release rings, under the player. Two triangles, so no allocation. */
    private drawItems() {
        const g = this.gfx;
        g.fillStyle(COLORS.powerup, 1);
        const r = POWERUP_ITEM_RADIUS;
        for (const item of this.world.items) {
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

    /** The countdown digit while readying, then "GO!" for a moment: one text, behind the whole play area. */
    private drawStartText() {
        const w = this.world;
        const t = this.startText;
        if (w.phase === 'ready') {
            const s = digitTime(w.phaseTime);
            this.setStartLabel(digitLabel(w.phaseTime), TEXT_CSS_COLOR);
            t.setScale(digitScale(s)).setAlpha(digitAlpha(s)).setVisible(true);
            return;
        }
        const p = goProgress(this.startFx.goAge);
        if (p < 0) {
            t.setVisible(false);
            return;
        }
        this.setStartLabel('GO!', FIELD_CSS_COLOR);
        t.setScale(goScale(p)).setAlpha(goAlpha(p)).setVisible(true);
    }

    private setStartLabel(label: string, color: string) {
        if (this.startText.text === label) return;
        this.startText.setText(label).setColor(color);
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
            // While boosted the edge is gold (blinking at the end) and the leeches' tint only reaches the fill.
            const edgeColor = w.powerupElapsed === null ? color : (edgeIsGold(w.powerupElapsed) ? COLORS.powerup : COLORS.field);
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
                g.lineStyle(POWERUP_PICKUP_RING_WIDTH, COLORS.powerup, fadeAlpha(pickup));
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

    /** A thin ring around an enemy the current stock would finish (release preview). Drawing only. */
    private drawPreviewRing(e: Enemy) {
        if (!this.previewHits.includes(e)) return;
        this.gfx.lineStyle(PREVIEW_RING_WIDTH, PREVIEW_RING_COLOR, PREVIEW_RING_ALPHA);
        this.gfx.strokeCircle(e.x, e.y, previewRingRadius(e));
    }

    private drawEnemy(e: Enemy) {
        const g = this.gfx;
        const r = e.radius;
        switch (e.kind) {
            case 'grunt': {
                const shake = e.state === 'warn' ? Math.sin((e.stateTime / GRUNT_WARN) * Math.PI * 16) * 3 : 0;
                const x = e.x + shake;
                g.fillStyle(COLORS.grunt, 1);
                g.fillTriangle(x - r, e.y - r * 0.7, x + r, e.y - r * 0.7, x, e.y + r);
                break;
            }
            case 'shooter': {
                const blinking = e.state === 'sweep-warn' && Math.floor(e.stateTime * 10) % 2 === 0;
                g.fillStyle(blinking ? COLORS.warn : COLORS.shooter, 1);
                g.fillRect(e.x - r, e.y - r, r * 2, r * 2);
                break;
            }
            case 'heavy': {
                // All chasing heavies flash together from the warning until the charge ends.
                const t = this.world.elapsed;
                const blinking = e.state === 'chase' && heavyPhase(t) !== 'surround' && Math.floor(t * 10) % 2 === 0;
                g.fillStyle(blinking ? COLORS.warn : COLORS.heavy, 1);
                g.fillCircle(e.x, e.y, r);
                g.lineStyle(3, 0xffffff, 0.6);
                g.strokeCircle(e.x, e.y, r * 0.6);
                break;
            }
            case 'splitter':
            case 'splitterChild':
            {
                // Parent and children share the same diamond, the children just smaller. The fill stays within the
                // hit radius; a child's outline is centred on the edge, so half its width pokes out.
                const w = r * DIAMOND_WIDTH_RATIO;
                // A child blinks white just before its dash, and keeps a white outline so it stays visible.
                g.fillStyle(e.kind === 'splitterChild' && childFlashesWhite(e) ? COLORS.warn : COLORS.splitter, 1);
                g.fillTriangle(e.x, e.y - r, e.x + w, e.y, e.x - w, e.y);
                g.fillTriangle(e.x, e.y + r, e.x + w, e.y, e.x - w, e.y);
                if (e.kind === 'splitterChild') {
                    g.lineStyle(SPLITTER_CHILD_OUTLINE_WIDTH, COLORS.childOutline, SPLITTER_CHILD_OUTLINE_ALPHA);
                    g.beginPath();
                    g.moveTo(e.x, e.y - r);
                    g.lineTo(e.x + w, e.y);
                    g.lineTo(e.x, e.y + r);
                    g.lineTo(e.x - w, e.y);
                    g.closePath();
                    g.strokePath();
                }
                break;
            }
            case 'armored': {
                this.drawArmored(e);
                break;
            }
            case 'carrier': {
                // A wide grey hexagon with a mark in the colour of the kind it drops.
                const h = r * CARRIER_HEIGHT_RATIO;
                g.fillStyle(COLORS.carrier, 1);
                const top = r * CARRIER_TOP_RATIO;
                g.fillRect(e.x - top, e.y - h, top * 2, h * 2);
                g.fillTriangle(e.x - r, e.y, e.x - top, e.y - h, e.x - top, e.y + h);
                g.fillTriangle(e.x + r, e.y, e.x + top, e.y - h, e.x + top, e.y + h);
                g.fillStyle(this.dropFlashes.isFlashing(e) ? COLORS.warn : COLORS[e.cargo], 1);
                g.fillCircle(e.x, e.y, h * CARRIER_MARK_RATIO);
                break;
            }
            case 'leech': {
                // A flat ellipse with a dark eye: apart from the round heavy by shape as well as colour.
                g.fillStyle(COLORS.leech, 1);
                g.fillEllipse(e.x, e.y, r * 2, r * LEECH_HEIGHT_RATIO * 2);
                g.fillStyle(COLORS.leechEye, 1);
                g.fillCircle(e.x, e.y, r * LEECH_EYE_RATIO);
                break;
            }
            case 'boss':
                // The boss shows its HP on the HUD bar instead of pips.
                this.drawBoss(e);
                return;
            default: {
                const blinking = e.state === 'warn' && Math.floor(e.stateTime * 10) % 2 === 0;
                g.fillStyle(blinking ? COLORS.warn : COLORS.rammer, 1);
                // Arrow head pointing along the charge direction (straight down until it locks on).
                const h = e.state === 'dash' ? e.heading : Math.PI / 2;
                const cos = Math.cos(h);
                const sin = Math.sin(h);
                g.fillTriangle(
                    e.x + cos * r * 1.3, e.y + sin * r * 1.3,
                    e.x - cos * r + sin * r, e.y - sin * r - cos * r,
                    e.x - cos * r - sin * r, e.y - sin * r + cos * r
                );
            }
        }
        // Remaining HP as small pips under each enemy; the flat carrier hull keeps them snug and hull-wide.
        const carrier = e.kind === 'carrier';
        // The armored pips sit below its shield.
        const below = carrier ? r * CARRIER_HEIGHT_RATIO : e.kind === 'leech' ? r * LEECH_HEIGHT_RATIO
            : e.kind === 'armored' ? r + ARMORED_SHIELD_GAP + ARMORED_SHIELD_WIDTH / 2 : r;
        const pitch = carrier ? CARRIER_PIP_PITCH : PIP_PITCH;
        g.fillStyle(0xffffff, 0.8);
        for (let i = 0; i < e.hp; i++) g.fillRect(e.x - (e.hp * pitch) / 2 + i * pitch, e.y + below + 4, 4, 3);
    }

    /** A pointed pentagon with its shield, an arc that always faces screen-down, under it. */
    private drawArmored(e: Enemy) {
        const g = this.gfx;
        const r = e.radius;
        const w = r * ARMORED_WIDTH_RATIO;
        const shoulder = e.y - r * ARMORED_SHOULDER_RATIO;
        const bottom = e.y + r * ARMORED_BOTTOM_RATIO;
        g.fillStyle(COLORS.armored, 1);
        g.fillTriangle(e.x, e.y - r, e.x + w, shoulder, e.x - w, shoulder);
        g.fillRect(e.x - w, shoulder, w * 2, bottom - shoulder);
        g.lineStyle(ARMORED_SHIELD_WIDTH, COLORS.shield, 1);
        g.beginPath();
        g.arc(e.x, e.y, r + ARMORED_SHIELD_GAP, Math.PI / 2 - ARMORED_SHIELD_HALF_ANGLE, Math.PI / 2 + ARMORED_SHIELD_HALF_ANGLE);
        g.strokePath();
    }

    /** A spiked gold disc with a dark core; flashes white while telegraphing a charge. */
    private drawBoss(e: Enemy) {
        const g = this.gfx;
        const r = e.radius;
        const blinking = e.state === 'warn' && Math.floor(e.stateTime * 10) % 2 === 0;
        g.fillStyle(blinking ? COLORS.warn : COLORS.boss, 1);
        const spikes = 10;
        // The scene's own clock keeps the spin going through ending (the world's playing clock stops there)
        // and holds it still while paused.
        const spin = this.spinClock * 0.5;
        for (let i = 0; i < spikes; i++) {
            const a = (Math.PI * 2 * i) / spikes + spin;
            const b = Math.PI / spikes;
            g.fillTriangle(
                e.x + Math.cos(a) * r * 1.25, e.y + Math.sin(a) * r * 1.25,
                e.x + Math.cos(a - b) * r * 0.8, e.y + Math.sin(a - b) * r * 0.8,
                e.x + Math.cos(a + b) * r * 0.8, e.y + Math.sin(a + b) * r * 0.8
            );
        }
        g.fillCircle(e.x, e.y, r);
        // The warning flash turns the whole boss white, core included.
        g.fillStyle(blinking ? COLORS.warn : COLORS.bossCore, 1);
        g.fillCircle(e.x, e.y, r * 0.45);
        if (hitFlashVisible(this.hitFlashAge)) {
            // On a white warning frame a white ring would vanish, so use the dark core color there.
            g.lineStyle(BOSS_HIT_FLASH_WIDTH, blinking ? COLORS.bossCore : COLORS.warn, 1);
            g.strokeCircle(e.x, e.y, r);
        }
    }

    /** The HP bar under the HUD band, shown only while a boss is on the field. */
    private drawBossBar() {
        const boss = this.world.boss;
        const hp = boss ? boss.hp : -1;
        if (hp === this.shownBossHp) return;
        this.shownBossHp = hp;
        const g = this.bossGfx;
        g.clear();
        this.bossLabel.setVisible(boss !== null);
        if (!boss) return;
        const x = this.bossBarX();
        const width = this.world.screen.width * BOSS_BAR_WIDTH_RATIO;
        g.fillStyle(COLORS.gaugeBack, 1);
        g.fillRect(x, HUD_HEIGHT, width, BOSS_BAR_HEIGHT);
        g.fillStyle(COLORS.boss, 1);
        g.fillRect(x, HUD_HEIGHT, width * (boss.hp / boss.maxHp), BOSS_BAR_HEIGHT);
    }

    /** "CHAIN ×n" and the window's remaining-time bar under the score; shown while the chain runs (level 2+). */
    private drawChain() {
        const w = this.world;
        const g = this.chainGfx;
        const since = w.chainSinceKill;
        if (!chainVisible(w.chainLevel, since)) {
            if (this.shownChain !== -1) {
                this.shownChain = -1;
                g.clear();
                this.chainText.setVisible(false);
            }
            return;
        }
        const level = w.chainLevel;
        const bossOut = w.boss !== null;
        const color = chainColor(level);
        const layout = chainLayout(bossOut);
        if (level !== this.shownChain || bossOut !== this.shownChainBoss) {
            this.shownChain = level;
            this.shownChainBoss = bossOut;
            this.chainText.setText(chainLabel(level)).setColor(cssColor(color)).setY(layout.textTop).setVisible(true);
        }
        g.clear();
        g.fillStyle(color, 0.25);
        g.fillRect(CHAIN_X, layout.barTop, CHAIN_BAR_W, layout.barHeight);
        g.fillStyle(color, 1);
        g.fillRect(CHAIN_X, layout.barTop, CHAIN_BAR_W * chainBarFraction(since), layout.barHeight);
    }

    private drawHud() {
        const w = this.world;
        if (w.score !== this.shownScore) {
            this.shownScore = w.score;
            this.scoreText.setText(`SCORE ${w.score}`);
        }
        if (w.player.lives !== this.shownLives) {
            this.shownLives = w.player.lives;
            this.livesText.setText(`LIFE ${'♥'.repeat(Math.max(w.player.lives, 0))}`);
        }
        const red = this.stockFlash.isRed;
        if (w.stock !== this.shownStock || red !== this.shownStockRed) {
            this.shownStock = w.stock;
            this.shownStockRed = red;
            this.stockText.setText(`${w.stock}/${STOCK_MAX}`).setColor(red ? cssColor(COLORS.gaugeDrained) : TEXT_CSS_COLOR);
            this.redrawGaugeAndButton();
        } else if (this.buttonFx.playing || this.buttonFxShown || this.halfButtonFx.playing || this.halfButtonFxShown) {
            this.redrawGaugeAndButton();
        }
        this.buttonFxShown = this.buttonFx.playing;
        this.halfButtonFxShown = this.halfButtonFx.playing;
        this.drawBossBar();
        this.drawChain();
        this.applyHudAlpha(w.phase === 'ready' ? hudAlpha(w.phaseTime) : 1);
        const center = w.bossAnnounce > 0 ? 'BOSS' : '';
        if (this.centerText.text !== center) this.centerText.setText(center).setColor(BOSS_CSS_COLOR);
        this.centerText.setAlpha(announceAlpha(w.bossAnnounce, w.phase === 'ending' || w.phase === 'over'));
    }

    /** Sets the opacity of every HUD object (score, life, stock, gauge, release button); does nothing when it is unchanged. */
    private applyHudAlpha(alpha: number) {
        if (alpha === this.shownHudAlpha) return;
        this.shownHudAlpha = alpha;
        this.hudGfx.setAlpha(alpha);
        this.scoreText.setAlpha(alpha);
        this.livesText.setAlpha(alpha);
        this.stockText.setAlpha(alpha);
        this.halfButtonText?.setAlpha(alpha);
    }

    private redrawGaugeAndButton() {
        const g = this.hudGfx;
        const stock = this.world.stock;
        const x = this.gaugeX();
        g.clear();
        g.fillStyle(COLORS.gaugeBack, 1);
        g.fillRect(x, GAUGE_Y, GAUGE_WIDTH, GAUGE_HEIGHT);
        g.fillStyle(this.shownStockRed ? COLORS.gaugeDrained : COLORS.gaugeFill, 1);
        g.fillRect(x, GAUGE_Y, GAUGE_WIDTH * (stock / STOCK_MAX), GAUGE_HEIGHT);
        if (!this.halfButtonText) return;
        // Each release button brightens once there is something to release, and reacts to its own press.
        this.drawReleaseButton(this.buttonX, this.buttonY, this.buttonFx, stock);
        this.drawReleaseButton(this.halfButtonX, this.halfButtonY, this.halfButtonFx, stock);
        this.drawBurstIcon(this.buttonX, this.buttonY);
    }

    private drawReleaseButton(x: number, y: number, fx: ButtonEffects, stock: number): void {
        const g = this.hudGfx;
        const { age, kind } = fx;
        const color = buttonColor(age, kind);
        const radius = buttonRadius(age, kind);
        g.fillStyle(color, buttonFillAlpha(age, kind, stock));
        g.fillCircle(x, y, radius);
        g.lineStyle(3, color, buttonStrokeAlpha(age, kind, stock));
        g.strokeCircle(x, y, radius);
    }

    /** The full release button's icon: a white burst of eight rays (the half-release button keeps its ½ text). */
    private drawBurstIcon(x: number, y: number): void {
        const g = this.hudGfx;
        g.lineStyle(BURST_ICON_WIDTH, COLORS.text, 1);
        for (let k = 0; k < BURST_ICON_RAYS; k++) {
            const a = (Math.PI * 2 * k) / BURST_ICON_RAYS;
            g.lineBetween(
                x + Math.cos(a) * BURST_ICON_INNER, y + Math.sin(a) * BURST_ICON_INNER,
                x + Math.cos(a) * BURST_ICON_OUTER, y + Math.sin(a) * BURST_ICON_OUTER
            );
        }
    }
}
