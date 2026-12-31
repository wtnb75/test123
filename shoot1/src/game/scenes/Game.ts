import * as Phaser from 'phaser';
const { Scene } = Phaser;
import {
    GAME_WIDTH, GAME_HEIGHT,
    PLAYER_RADIUS, PLAYER_SPEED,
    BULLET_RADIUS, ENEMY_RADIUS,
    MINE_RADIUS, MINE_EXPLODE_RADIUS,
    MINE_TIMEOUT_SEC, MINE_BLINK_SEC,
    MINE_INITIAL_COUNT,
    KILL_POPUP_FONT_PX, KILL_POPUP_MS, KILL_POPUP_RISE,
    ITEM_RADIUS, BARRIER_RING_MARGIN,
    BG_STAR_COUNT, BG_STAR_SPEED_MIN, BG_STAR_SPEED_MAX, BG_SCANLINE_GAP, BG_SCANLINE_ALPHA,
    PAUSE_DIM_ALPHA,
    HUD_FONT_PX, BOMB_LABEL_FONT_PX
} from '../core/constants';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { createPause, gameKeyDown, pauseKeyDown, acceptPointerDown, rotatePromptChanged } from '../core/pause';
import { RotateGuard } from './rotateGuard';
import { MoveKeys, TouchControls, type Direction } from '../core/input';
import { advanceStar, backdropColorOf, ENEMY_SHAPE, PLAYER_SHAPE, TOUGH_SHAPE } from '../core/look';
import { bulletRotation, countdownRingRadius, isInBlastWarning, rippleState, toughEnemyLook } from '../core/visuals';
import { bulletTextureKey } from './bulletTextures';
import {
    circlesOverlap,
    clampPosition
} from '../core/physics';
import { addExplosionScore, createScoreState, placeKillPopup, totalScore, type Point } from '../core/score';
import {
    createFieldState, stepField,
    type BulletState, type EnemyState, type FieldEvents
} from '../core/field';
import { createMinefield, stepMinefield, throwMineAt, type Explosion, type MineBody } from '../core/minefield';
import { canPlaceMine, placeMine, replenishMine, createMineState, type MineState } from '../core/mine';
import {
    addMine, advanceBarrier, advanceBlastBoost, advanceItemY, blastRadiusMultiplier, blastRemainingFraction,
    createBarrierState, createBlastBoostState, graceAlpha, isGraceActive, isItemGone, itemSpawnX,
    itemTouchesPlayer, mineDots, pickUpBarrier, pickUpBlastBoost, resolveFailure, rollItemDrop,
    type BarrierState, type BlastBoostState, type ItemKind
} from '../core/powerup';
import { rushTouchesPlayer } from '../core/soloEnemy';

// --- 型定義 ---
type MineView = {
    gfx: Phaser.GameObjects.Arc;
    ripple: Phaser.GameObjects.Arc | null;     // placement ripple
    countdown: Phaser.GameObjects.Arc | null;  // shrinking countdown ring
    warning: Phaser.GameObjects.Arc | null;    // blast warning ring
};

type Item = {
    kind: ItemKind;
    x: number;
    y: number;
    gfx: Phaser.GameObjects.Graphics;
};

// ジョイスティックの表示（押下状態は core/input の JoystickInput が持つ）
const JOYSTICK_BASE_RADIUS = 56;
const JOYSTICK_THUMB_RADIUS = 22;
const JOYSTICK_DEADZONE = 8;
const JOYSTICK_HOME_X = 80;
const JOYSTICK_HOME_Y = GAME_HEIGHT - 90;
const BOMB_BTN_RADIUS = 36;
const MINE_RING_DEPTH = 4.5;
const ITEM_DEPTH = 3.5;
const BARRIER_RING_DEPTH = 0.5;
const KILL_POPUP_DEPTH = 23; // above the virtual controller
const CAUSE_TEXT_DEPTH = 24; // a popup must not hide the cause of death
const BARRIER_COLOR = 0x00e5ff;
const BLAST_COLOR = 0xff8800;
const BLAST_BAR_X = 100;
const BLAST_BAR_Y = 99;
const BLAST_BAR_WIDTH = 140;
const BLAST_BAR_HEIGHT = 10;

// Auto-pause veil (docs/spec/pause.md): above the HUD (10), the virtual controller (20, 21),
// the kill popups (23) and the death cause text (24).
const PAUSE_LAYER_DEPTH = 30;
const PAUSE_TITLE = 'PAUSED';
const PAUSE_HINT = 'Tap or press SPACE / ENTER to resume';
const PAUSE_TITLE_FONT_PX = 48;
const PAUSE_HINT_FONT_PX = 20;
const PAUSE_TITLE_OFFSET_Y = -20;
const PAUSE_HINT_OFFSET_Y = 35;

// Fills a convex polygon given as offsets from the origin (a fan of triangles from the first vertex).
function drawPolygon(g: Phaser.GameObjects.Graphics, shape: ReadonlyArray<readonly [number, number]>, color: number): void {
    g.fillStyle(color, 1);
    for (let i = 1; i < shape.length - 1; i += 1) {
        g.fillTriangle(shape[0][0], shape[0][1], shape[i][0], shape[i][1], shape[i + 1][0], shape[i + 1][1]);
    }
}

// Outlines a closed polygon given as offsets from the origin, one line per edge.
function strokePolygon(
    g: Phaser.GameObjects.Graphics, shape: ReadonlyArray<readonly [number, number]>, color: number, width: number
): void {
    g.lineStyle(width, color, 1);
    for (let i = 0; i < shape.length; i += 1) {
        const a = shape[i];
        const b = shape[(i + 1) % shape.length];
        g.lineBetween(a[0], a[1], b[0], b[1]);
    }
}

export class Game extends Scene {
    // ゲームオブジェクト
    private playerGfx!: Phaser.GameObjects.Graphics;
    private backdrop!: Phaser.GameObjects.Rectangle;
    private backdropColor = -1;
    private stars: { gfx: Phaser.GameObjects.Arc; speed: number }[] = [];
    // enemies and bullets live in core (field); the Scene only keeps their game objects, by id
    protected field = createFieldState();
    private enemyGfx = new Map<number, Phaser.GameObjects.Graphics>();
    private bulletGfx = new Map<number, Phaser.GameObjects.Image>();
    // mines live in core (minefield); the Scene only keeps their game objects, by mine id
    protected minefield = createMinefield();
    private mineViews = new Map<number, MineView>();
    private items: Item[] = [];

    // 状態
    protected mineState!: MineState;
    private barrier: BarrierState = createBarrierState();
    private blastBoost: BlastBoostState = createBlastBoostState();
    private scoreState = createScoreState();
    private framePopups: Point[] = []; // popups placed this update, so later ones keep off them
    protected elapsedMs = 0;
    protected gameOver = false;
    private mineQueued = false;
    private readonly moveKeys = new MoveKeys();

    // 自動一時停止（docs/spec/pause.md）
    private pause = createPause();
    private pauseLayer!: Phaser.GameObjects.Container;
    /** Whether the pause's freeze was applied to timers and tweens (compared on every frame). */
    private pauseApplied = false;
    /** Seconds to advance the game by this frame, set in `onPreUpdate` (0 while paused). */
    protected frameDt = 0;
    /** The "rotate to portrait" notice (docs/spec.md「画面の大きさと回転の案内」). */
    private rotateGuard!: RotateGuard;

    // キー入力
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    private keyW!: Phaser.Input.Keyboard.Key;
    private keyA!: Phaser.Input.Keyboard.Key;
    private keyS!: Phaser.Input.Keyboard.Key;
    private keyD!: Phaser.Input.Keyboard.Key;
    private keyZ!: Phaser.Input.Keyboard.Key;
    private keyEnter!: Phaser.Input.Keyboard.Key;

    // HUD
    private hudText!: Phaser.GameObjects.Text;
    private mineText!: Phaser.GameObjects.Text;
    private barrierText!: Phaser.GameObjects.Text;
    private barrierRing!: Phaser.GameObjects.Arc;
    private blastText!: Phaser.GameObjects.Text;
    private blastBarBg!: Phaser.GameObjects.Rectangle;
    private blastBar!: Phaser.GameObjects.Rectangle;

    // 仮想コントローラ
    private isTouchDevice = false;
    private joystickBase!: Phaser.GameObjects.Arc;
    private joystickThumb!: Phaser.GameObjects.Arc;
    private touch = new TouchControls();
    private bombBtnGfx!: Phaser.GameObjects.Arc;
    private bombBtnLabel!: Phaser.GameObjects.Text;

    // プレイヤー座標
    protected px = GAME_WIDTH / 2;
    protected py = GAME_HEIGHT - 80;

    constructor(key = 'Game') {
        super(key);
    }

    protected resetRun(): void {
        this.gameOver = false;
        this.mineQueued = false;
        this.moveKeys.clear();
        this.touch.clear();
        this.field = createFieldState();
        this.enemyGfx = new Map();
        this.bulletGfx = new Map();
        this.minefield = createMinefield();
        this.mineViews = new Map();
        this.items = [];
        this.barrier = createBarrierState();
        this.blastBoost = createBlastBoostState();
        this.scoreState = createScoreState();
        this.mineState = createMineState(MINE_INITIAL_COUNT);
        this.elapsedMs = 0;
        this.pause = createPause();
        this.pauseApplied = false;
        this.frameDt = 0;
        this.time.paused = false;
        this.px = GAME_WIDTH / 2;
        this.py = GAME_HEIGHT - 80;
    }

    /** The background, player and barrier ring shared by Game and Demo. */
    protected createWorld(): void {
        // 背景（下地・走査線・流れる星。すべて他の描画より下）
        this.backdropColor = -1;
        this.backdrop = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x0a0a1a).setDepth(-10);
        const scanlines = this.add.graphics().setDepth(-9);
        scanlines.lineStyle(1, 0xffffff, BG_SCANLINE_ALPHA);
        for (let y = 0; y < GAME_HEIGHT; y += BG_SCANLINE_GAP) {
            scanlines.lineBetween(0, y, GAME_WIDTH, y);
        }
        this.stars = [];
        for (let i = 0; i < BG_STAR_COUNT; i += 1) {
            const x = Math.random() * GAME_WIDTH;
            const y = Math.random() * GAME_HEIGHT;
            const speed = BG_STAR_SPEED_MIN + Math.random() * (BG_STAR_SPEED_MAX - BG_STAR_SPEED_MIN);
            this.stars.push({ gfx: this.add.circle(x, y, 1, 0xffffff, 0.6).setDepth(-9), speed });
        }

        // プレイヤー（頂点が上の三角形。当たり判定は円のまま）
        this.playerGfx = this.add.graphics({ x: this.px, y: this.py });
        drawPolygon(this.playerGfx, PLAYER_SHAPE, 0x00e5ff);
        this.barrierRing = this.add.circle(this.px, this.py, PLAYER_RADIUS + BARRIER_RING_MARGIN)
            .setStrokeStyle(2, BARRIER_COLOR).setDepth(BARRIER_RING_DEPTH).setVisible(false);
    }

    create() {
        this.resetRun();
        this.createWorld();

        // キー設定
        this.cursors = this.input.keyboard!.createCursorKeys();
        this.keyW = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W);
        this.keyA = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A);
        this.keyS = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S);
        this.keyD = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D);
        this.keyZ = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.Z);
        this.keyEnter = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
        this.bindKeys();

        // HUD
        this.hudText = this.add.text(10, 10, '', {
            fontFamily: 'monospace', fontSize: HUD_FONT_PX, color: '#ffffff'
        }).setDepth(10);
        this.mineText = this.add.text(10, 36, '', {
            fontFamily: 'monospace', fontSize: HUD_FONT_PX, color: '#ffdd00'
        }).setDepth(10);
        this.barrierText = this.add.text(10, 62, 'BARRIER', {
            fontFamily: 'monospace', fontSize: HUD_FONT_PX, color: '#00e5ff'
        }).setDepth(10).setVisible(false);
        this.blastText = this.add.text(10, 88, 'BLAST', {
            fontFamily: 'monospace', fontSize: HUD_FONT_PX, color: '#ff8800'
        }).setDepth(10).setVisible(false);
        this.blastBarBg = this.add.rectangle(BLAST_BAR_X, BLAST_BAR_Y, BLAST_BAR_WIDTH, BLAST_BAR_HEIGHT, 0x553300)
            .setOrigin(0, 0.5).setDepth(10).setVisible(false);
        this.blastBar = this.add.rectangle(BLAST_BAR_X, BLAST_BAR_Y, BLAST_BAR_WIDTH, BLAST_BAR_HEIGHT, BLAST_COLOR)
            .setOrigin(0, 0.5).setDepth(10).setVisible(false);

        // タッチデバイス判定
        this.isTouchDevice = this.sys.game.device.input.touch;
        this.setupVirtualController();
        this.createPauseLayer();
        bindPauseTriggers(this, this.pause);
        // The rotate notice pauses the run and drops the input in flight (it never resumes by itself).
        this.rotateGuard = new RotateGuard(this, (active) => {
            rotatePromptChanged(this.pause, active);
            if (!active) return;
            this.moveKeys.clear();
            this.touch.clear();
            this.resetJoystickView();
            this.mineQueued = false;
            this.input.keyboard?.resetKeys();
        });

        // Runs before the Scene's Clock and Tween updates, so a pause applies on its first frame (no timer or
        // tween ticks while paused) and a resumed frame advances everything normally.
        this.events.on('preupdate', this.onPreUpdate);
        this.events.once('shutdown', () => {
            this.events.off('preupdate', this.onPreUpdate);
            this.input.keyboard?.removeAllKeys(true);
            this.moveKeys.clear();
            this.touch.clear();
            this.mineQueued = false;
        });

        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle: a read-only snapshot of the run
            // and the Scene itself, so the browser QA scripts (scripts/qa) can set up and check situations.
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => {
                    const snapshot = {
                        scene: this,
                        gameOver: this.gameOver,
                        paused: this.pause.isPaused,
                        guard: this.rotateGuard.active,
                        elapsedMs: this.elapsedMs,
                        px: this.px,
                        py: this.py,
                        mineStock: this.mineState.count,
                        barrier: { ...this.barrier },
                        blast: { ...this.blastBoost },
                        items: this.items.map((i) => ({ kind: i.kind, x: i.x, y: i.y })),
                        enemies: this.field.enemies.map((e) => ({ kind: e.kind, x: e.x, y: e.y })),
                        bullets: this.field.bullets.length,
                        mines: this.minefield.mines.map((m) => ({ x: m.x, y: m.y, age: m.age })),
                        hud: {
                            mine: this.mineText.text, barrierShown: this.barrierText.visible,
                            ringShown: this.barrierRing.visible, playerAlpha: this.playerGfx.alpha,
                            blastShown: this.blastText.visible
                        }
                    };
                    return {
                        ...snapshot,
                        toJSON: () => ({
                            ...snapshot,
                            scene: 'Game',
                            gameOver: snapshot.gameOver,
                            paused: snapshot.paused,
                            guard: snapshot.guard,
                            elapsedMs: snapshot.elapsedMs,
                            px: snapshot.px,
                            py: snapshot.py,
                            mineStock: snapshot.mineStock,
                            barrier: snapshot.barrier,
                            blast: snapshot.blast,
                            items: snapshot.items,
                            enemies: snapshot.enemies,
                            bullets: snapshot.bullets,
                            mines: snapshot.mines,
                            hud: snapshot.hud
                        })
                    };
                }
            });
            this.events.once('shutdown', () => {
                delete (window as unknown as Record<string, unknown>).__qa;
            });
        }

        // タッチ入力
        this.input.on('pointerdown', this.onPointerDown, this);
        this.input.on('pointermove', this.onPointerMove, this);
        this.input.on('pointerup', this.onPointerUp, this);
        this.input.on('pointercancel', this.onPointerUp, this);
        this.input.on('gameout', this.onInputLost, this);
        this.input.on('gameblur', this.onInputLost, this);
    }

    /** The movement velocity for this frame; Demo overrides it with the bot's input. */
    protected readMoveVelocity(): { x: number; y: number } {
        if (this.isTouchDevice && this.touch.joystick.active) {
            return this.touch.joystick.velocity(JOYSTICK_DEADZONE, JOYSTICK_BASE_RADIUS, PLAYER_SPEED);
        }
        return this.moveKeys.velocity(PLAYER_SPEED);
    }

    /** Whether to place a mine this frame; Demo overrides it with the bot's request. */
    protected consumeMineRequest(): boolean {
        if (!this.mineQueued) return false;
        this.mineQueued = false;
        return true;
    }

    private setupVirtualController() {
        const jx = JOYSTICK_HOME_X;
        const jy = JOYSTICK_HOME_Y;
        this.joystickBase = this.add.circle(jx, jy, JOYSTICK_BASE_RADIUS, 0x444466, 0.5).setDepth(20);
        this.joystickThumb = this.add.circle(jx, jy, JOYSTICK_THUMB_RADIUS, 0x8888cc, 0.8).setDepth(21);

        const bx = GAME_WIDTH - 80;
        const by = GAME_HEIGHT - 90;
        this.bombBtnGfx = this.add.circle(bx, by, BOMB_BTN_RADIUS, 0xcc4400, 0.7).setDepth(20);
        this.bombBtnLabel = this.add.text(bx, by, 'BOMB', {
            fontFamily: 'monospace', fontSize: BOMB_LABEL_FONT_PX, color: '#ffffff'
        }).setOrigin(0.5).setDepth(21);

        const visible = this.isTouchDevice;
        this.joystickBase.setVisible(visible);
        this.joystickThumb.setVisible(visible);
        this.bombBtnGfx.setVisible(visible);
        this.bombBtnLabel.setVisible(visible);
    }

    private bindKeys() {
        const move = (key: Phaser.Input.Keyboard.Key, dir: Direction) => {
            key.on('down', (_k: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
                // The pause takes a press while paused (or just triggered) and every auto-repeat;
                // the rotate notice takes every key (docs/spec/pause.md 停止のきっかけ).
                if (gameKeyDown(this.pause, event.keyCode, event.repeat, this.rotateGuard.active)) {
                    this.moveKeys.keyDown(dir, event.repeat);
                }
            });
            key.on('up', () => this.moveKeys.keyUp(dir));
        };
        move(this.cursors.left, 'left');
        move(this.cursors.right, 'right');
        move(this.cursors.up, 'up');
        move(this.cursors.down, 'down');
        move(this.keyW, 'up');
        move(this.keyA, 'left');
        move(this.keyS, 'down');
        move(this.keyD, 'right');

        // Space (mine and resume), Z (mine) and Enter (resume): only a press the pause or notice
        // does not take is a mine.
        const mineOrResume = (_k: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
            if (pauseKeyDown(this.pause, event.keyCode, event.repeat, this.rotateGuard.active)) {
                this.mineQueued = true;
            }
        };
        this.cursors.space.on('down', mineOrResume);
        this.keyZ.on('down', mineOrResume);
        this.keyEnter.on('down', mineOrResume);
    }

    /** The veil: a dark layer with the title and the hint, fixed to the logical screen. */
    private createPauseLayer() {
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: GAME_WIDTH / 2,
            y: GAME_HEIGHT / 2 + offsetY,
            text: content,
            style: { fontFamily: 'monospace', fontSize, color }
        });
        this.pauseLayer = createPauseOverlay(this, {
            width: GAME_WIDTH,
            height: GAME_HEIGHT,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: text(PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE, PAUSE_TITLE_FONT_PX, '#ffffff'),
            hint: text(PAUSE_HINT_OFFSET_Y, PAUSE_HINT, PAUSE_HINT_FONT_PX, '#aaaaaa')
        });
    }

    private onPreUpdate = (_time: number, delta: number) => {
        this.frameDt = this.pause.frame(delta);
        this.syncPause();
    };

    /**
     * Shows the veil while paused and freezes timers and tweens with the game. On pause start, drops the
     * input in flight and cuts a running shake, so the still frame under the veil stays still.
     */
    private syncPause() {
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        if (paused !== this.pauseApplied) {
            this.pauseApplied = paused;
            this.time.paused = paused;
            for (const tween of this.tweens.getTweens()) {
                if (paused) tween.pause();
                else tween.resume();
            }
        }
        if (!this.pause.pausedThisFrame) return;
        this.moveKeys.clear();
        this.touch.clear();
        this.resetJoystickView();
        this.mineQueued = false;
        this.input.keyboard?.resetKeys();
        this.cameras.main.shakeEffect.reset();
    }

    private resetJoystickView() {
        this.joystickBase.setPosition(JOYSTICK_HOME_X, JOYSTICK_HOME_Y);
        this.joystickThumb.setPosition(JOYSTICK_HOME_X, JOYSTICK_HOME_Y);
    }

    private onPointerDown(pointer: Phaser.Input.Pointer) {
        // a resume tap neither places a mine nor drags; the rotate notice takes the tap without resuming
        if (!acceptPointerDown(this.pause, this.rotateGuard.active)) return;
        if (!this.isTouchDevice) return;

        const bx = GAME_WIDTH - 80;
        const by = GAME_HEIGHT - 90;
        const dx = pointer.x - bx;
        const dy = pointer.y - by;
        if (dx * dx + dy * dy < BOMB_BTN_RADIUS * BOMB_BTN_RADIUS) {
            // ボムボタン: このポインタを記録して地雷設置（ジョイスティックとは独立して処理）
            this.touch.bombDown(pointer.id);
            this.tryPlaceMine();
            return;
        }

        // ジョイスティック: すでに別の指で動いている場合は新規タッチで上書きしない
        if (this.touch.joystick.down(pointer.id, pointer.x, pointer.y)) {
            this.joystickBase.setPosition(pointer.x, pointer.y);
            this.joystickThumb.setPosition(pointer.x, pointer.y);
        }
    }

    private onPointerMove(pointer: Phaser.Input.Pointer) {
        if (this.rotateGuard.active || !this.isTouchDevice) return;
        if (!this.touch.joystick.move(pointer.id, pointer.x, pointer.y)) return;

        const dx = this.touch.joystick.currentX - this.touch.joystick.startX;
        const dy = this.touch.joystick.currentY - this.touch.joystick.startY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const clamped = Math.min(dist, JOYSTICK_BASE_RADIUS);
        const thumbX = this.touch.joystick.startX + (dist > 0 ? (dx / dist) * clamped : 0);
        const thumbY = this.touch.joystick.startY + (dist > 0 ? (dy / dist) * clamped : 0);
        this.joystickThumb.setPosition(thumbX, thumbY);
    }

    private onPointerUp(pointer: Phaser.Input.Pointer) {
        if (this.rotateGuard.active || !this.isTouchDevice) return;
        if (this.touch.joystick.up(pointer.id)) this.resetJoystickView();
        this.touch.bombUp(pointer.id);
    }

    private onInputLost() {
        if (!this.isTouchDevice) return;

        // フォーカス喪失時にポインタIDが残ると、再利用されたIDで入力不能になることがある
        this.touch.clear();
        this.resetJoystickView();
    }

    private tryPlaceMine() {
        if (!canPlaceMine(this.mineState, this.gameOver)) return;

        // thrown up from the player: not when its landing point would overlap one already there (or still flying)
        const mine = throwMineAt(this.minefield, this.px, this.py);
        if (!mine) return;

        const gfx = this.add.circle(mine.x, mine.y, MINE_RADIUS, 0xffdd00).setDepth(5);
        this.mineViews.set(mine.id, { gfx, ripple: null, countdown: null, warning: null });
        this.mineState = placeMine(this.mineState);
    }

    private destroyMineRings(view: MineView) {
        view.ripple?.destroy();
        view.countdown?.destroy();
        view.warning?.destroy();
        view.ripple = null;
        view.countdown = null;
        view.warning = null;
    }

    private updateMineRings(mine: MineBody, view: MineView) {
        const ripple = rippleState(mine.age);
        if (!view.ripple && ripple) {
            // the placement ripple starts at the landing point, when the thrown mine becomes a mine
            view.ripple = this.add.circle(mine.x, mine.y, ripple.radius)
                .setStrokeStyle(2, 0xffdd00, ripple.alpha).setDepth(MINE_RING_DEPTH);
        }
        if (view.ripple && ripple) {
            view.ripple.setRadius(ripple.radius);
            view.ripple.setStrokeStyle(2, 0xffdd00, ripple.alpha);
        } else if (view.ripple) {
            view.ripple.destroy();
            view.ripple = null;
        }

        const blastMultiplier = blastRadiusMultiplier(this.blastBoost);
        const blastRadius = MINE_EXPLODE_RADIUS * blastMultiplier;
        const countdownRadius = countdownRingRadius(mine.age, blastMultiplier);
        if (countdownRadius !== null) {
            view.countdown ??= this.add.circle(mine.x, mine.y, countdownRadius)
                .setStrokeStyle(2, 0xffee99, 0.7).setDepth(MINE_RING_DEPTH);
            view.countdown.setRadius(countdownRadius);
        }

        const inBlast = isInBlastWarning(mine.x, mine.y, this.px, this.py, blastMultiplier);
        if (inBlast) {
            view.warning ??= this.add.circle(mine.x, mine.y, blastRadius)
                .setStrokeStyle(3, 0xff3333, 0.85).setDepth(MINE_RING_DEPTH + 0.1);
            view.warning.setRadius(blastRadius);
        }
        view.warning?.setVisible(inBlast);
    }

    /** Draws a tough enemy's hexagon for its remaining health (full or hurt); hit area stays the 14 px circle. */
    private drawToughGfx(gfx: Phaser.GameObjects.Graphics, hp: number) {
        const look = toughEnemyLook(hp);
        gfx.clear();
        drawPolygon(gfx, TOUGH_SHAPE, look.fill);
        strokePolygon(gfx, TOUGH_SHAPE, look.outline, look.outlineWidth);
    }

    /** Redraws the tough enemies still on the field, after an explosion may have taken a point from one. */
    private refreshToughEnemies() {
        for (const enemy of this.field.enemies) {
            if (enemy.kind !== 'tough') continue;
            const gfx = this.enemyGfx.get(enemy.id);
            if (gfx) this.drawToughGfx(gfx, enemy.hp ?? 1);
        }
    }

    /** Draws a newly spawned enemy: a diamond (formation, rusher), a dot-in-circle (stopper) or a hexagon (tough). */
    private createEnemyGfx(enemy: EnemyState) {
        const gfx = this.add.graphics({ x: enemy.x, y: enemy.y }).setDepth(4);
        if (enemy.kind === 'tough') {
            this.drawToughGfx(gfx, enemy.hp ?? 1);
        } else if (enemy.kind === 'stop') {
            // 停止して撃つ敵: 赤い円に白い点（当たり判定は ENEMY_RADIUS の円）
            gfx.fillStyle(0xff4444, 1).fillCircle(0, 0, ENEMY_RADIUS);
            gfx.fillStyle(0xffffff, 1).fillCircle(0, 0, 2);
        } else {
            // 突進する敵は、頂点（ENEMY_SHAPE の上の頂点）を進む向きに合わせる
            if (enemy.kind === 'rush') gfx.setRotation(Math.atan2(enemy.vy, enemy.vx) + Math.PI / 2);
            drawPolygon(gfx, ENEMY_SHAPE, 0xff4444);
        }
        this.enemyGfx.set(enemy.id, gfx);
    }

    private createBulletGfx(b: BulletState) {
        const gfx = this.add.image(b.x, b.y, bulletTextureKey(b.type)).setDepth(3).setRotation(bulletRotation(b.vx, b.vy));
        this.bulletGfx.set(b.id, gfx);
    }

    private destroyEnemyGfx(ids: readonly number[]) {
        for (const id of ids) {
            this.enemyGfx.get(id)?.destroy();
            this.enemyGfx.delete(id);
        }
    }

    private destroyBulletGfx(ids: readonly number[]) {
        for (const id of ids) {
            this.bulletGfx.get(id)?.destroy();
            this.bulletGfx.delete(id);
        }
    }

    /** Makes the game objects match core: create what spawned, destroy what is gone, then place every one. */
    private syncField(events: FieldEvents) {
        for (const e of events.spawnedEnemies) this.createEnemyGfx(e);
        for (const b of events.spawnedBullets) this.createBulletGfx(b);
        this.destroyEnemyGfx(events.removedEnemyIds);
        this.destroyBulletGfx(events.removedBulletIds);
        for (const e of this.field.enemies) this.enemyGfx.get(e.id)?.setPosition(e.x, e.y);
        for (const b of this.field.bullets) this.bulletGfx.get(b.id)?.setPosition(b.x, b.y);
    }

    /** Draws what the mine core reports, in its order: the mines are gone, their stock comes back, the swept enemies and bullets go. */
    private applyExplosions(explosions: readonly Explosion[]) {
        if (explosions.length === 0) return; // called every update: nothing to draw and no health changed
        for (const ex of explosions) {
            const view = this.mineViews.get(ex.mineId);
            if (view) {
                view.gfx.destroy();
                this.destroyMineRings(view);
                this.mineViews.delete(ex.mineId);
            }
            this.mineState = replenishMine(this.mineState);

            // each removed enemy may drop an item, rolled in the enemy list's order (docs/spec/power-ups.md)
            for (const enemy of ex.removedEnemies) this.maybeDropItem(enemy.x, enemy.y);
            this.destroyEnemyGfx(ex.removedEnemies.map((e) => e.id));
            this.destroyBulletGfx(ex.removedBulletIds);

            // explosion visual (colour and shake grow with the chain count)
            const EXPLOSION_COLORS = [0xff8800, 0xff4400, 0xff0000, 0x9900ff];
            const color = EXPLOSION_COLORS[Math.min(ex.chainCount, EXPLOSION_COLORS.length - 1)];
            const delayMs = ex.chainCount * 100;
            const shakeIntensity = 0.008 + ex.chainCount * 0.004;
            const shakeDuration = 250 + ex.chainCount * 100;
            const points = addExplosionScore(this.scoreState, ex);
            const popup = points > 0 ? placeKillPopup(ex.x, ex.y, this.framePopups) : null;
            if (popup) this.framePopups.push(popup);
            this.time.delayedCall(delayMs, () => {
                const circle = this.add.circle(ex.x, ex.y, ex.radius, color, 0.5).setDepth(6);
                this.tweens.add({
                    targets: circle,
                    alpha: 0,
                    scaleX: 1.3,
                    scaleY: 1.3,
                    duration: 400,
                    onComplete: () => circle.destroy()
                });
                this.cameras.main.shake(shakeDuration, shakeIntensity);
                if (popup) this.showKillPopup(popup, points);
            });
        }
        this.refreshToughEnemies();
    }

    /** Shows the points of one explosion; a tween, so it also plays during the game-over animation. */
    private showKillPopup({ x, y }: Point, points: number) {
        const text = this.add.text(x, y, `+${points}`, {
            fontFamily: 'monospace', fontSize: KILL_POPUP_FONT_PX, color: '#ffee88',
            stroke: '#000000', strokeThickness: 6
        }).setOrigin(0.5).setDepth(KILL_POPUP_DEPTH);
        this.tweens.add({
            targets: text,
            y: y - KILL_POPUP_RISE,
            alpha: 0,
            duration: KILL_POPUP_MS,
            ease: 'Cubic.easeIn',
            onComplete: () => text.destroy()
        });
    }

    /** Moves the mines, blinks the last seconds and updates the rings of the mines landed on the field. */
    private updateMineViews() {
        for (const mine of this.minefield.mines) {
            const view = this.mineViews.get(mine.id);
            if (!view) continue;
            view.gfx.setPosition(mine.x, mine.y);
            if (mine.flight) continue; // in the air: no blink, no rings, no warning
            const remaining = MINE_TIMEOUT_SEC - mine.age;
            if (remaining <= MINE_BLINK_SEC) {
                const freq = 2 + (1 - remaining / MINE_BLINK_SEC) * 8;
                view.gfx.setVisible(Math.sin(mine.age * freq * Math.PI) > 0);
            }
            this.updateMineRings(mine, view);
        }
    }

    /** A game-over cause happened: true when the game ends; false when the barrier (or its grace window) took it. */
    private fail(cause: string): boolean {
        const result = resolveFailure(this.barrier);
        this.barrier = result.state;
        if (result.outcome !== 'gameover') return false;
        this.triggerGameOver(cause);
        return true;
    }

    private maybeDropItem(x: number, y: number) {
        const kind = rollItemDrop(Math.random);
        if (kind === null) return;
        const ix = itemSpawnX(x);
        const gfx = this.add.graphics({ x: ix, y }).setDepth(ITEM_DEPTH);
        if (kind === 'mine') {
            gfx.fillStyle(0xffdd00, 1);
            gfx.fillCircle(0, 0, ITEM_RADIUS);
            gfx.lineStyle(2, 0x000000, 1);
            const arm = ITEM_RADIUS * 0.6;
            gfx.lineBetween(-arm, 0, arm, 0);
            gfx.lineBetween(0, -arm, 0, arm);
        } else if (kind === 'barrier') {
            gfx.lineStyle(3, BARRIER_COLOR, 1);
            gfx.strokeCircle(0, 0, ITEM_RADIUS);
        } else {
            gfx.fillStyle(BLAST_COLOR, 1);
            gfx.fillCircle(0, 0, ITEM_RADIUS);
            gfx.fillStyle(0xffffff, 1);
            gfx.fillCircle(0, 0, ITEM_RADIUS * 0.35);
        }
        this.items.push({ kind, x: ix, y, gfx });
    }

    /** Items fall, leave below the screen, and are picked up by touching the player (oldest first). */
    private updateItems(dt: number) {
        if (this.items.length === 0) return;
        const kept: Item[] = [];
        for (const item of this.items) {
            item.y = advanceItemY(item.y, dt);
            if (isItemGone(item.y)) {
                item.gfx.destroy();
            } else if (itemTouchesPlayer(item.x, item.y, this.px, this.py)) {
                if (item.kind === 'mine') this.mineState = addMine(this.mineState);
                else if (item.kind === 'barrier') this.barrier = pickUpBarrier(this.barrier);
                else this.blastBoost = pickUpBlastBoost(this.blastBoost);
                item.gfx.destroy();
            } else {
                item.gfx.setPosition(item.x, item.y);
                kept.push(item);
            }
        }
        this.items = kept;
    }

    private triggerGameOver(cause = '') {
        this.gameOver = true;
        const score = totalScore(this.scoreState, this.elapsedMs);
        // the frame that ends the game skips the HUD update, so show the final score here
        this.setFinalHudScore(score);

        // プレイヤーを非表示
        this.playerGfx.setVisible(false);

        // 白フラッシュ（中心から拡散）
        const burst = this.add.circle(this.px, this.py, PLAYER_RADIUS, 0xffffff, 1).setDepth(15);
        this.tweens.add({
            targets: burst,
            scaleX: 6,
            scaleY: 6,
            alpha: 0,
            duration: 600,
            ease: 'Power2',
            onComplete: () => burst.destroy()
        });

        // シアンリング
        const ring = this.add.circle(this.px, this.py, PLAYER_RADIUS * 2, 0x00e5ff, 0.7).setDepth(14);
        this.tweens.add({
            targets: ring,
            scaleX: 5,
            scaleY: 5,
            alpha: 0,
            duration: 500,
            ease: 'Power1',
            onComplete: () => ring.destroy()
        });

        this.cameras.main.shake(300, 0.015);

        this.drawCauseText(cause);
        this.onGameOver(score);
    }

    /** Hooks overriding Scene behaviour for Demo (Game keeps the normal behaviour). */
    protected setFinalHudScore(score: number): void {
        this.hudText.setText(`SCORE: ${score}`);
    }

    protected drawCauseText(cause: string): void {
        if (!cause) return;
        const causeText = this.add.text(this.px, this.py - 30, cause, {
            fontFamily: 'monospace', fontSize: 24, color: '#ff4444',
            stroke: '#000000', strokeThickness: 4
        }).setOrigin(0.5).setDepth(CAUSE_TEXT_DEPTH);
        this.tweens.add({
            targets: causeText,
            y: this.py - 90,
            alpha: 0,
            duration: 700,
            ease: 'Power1',
            onComplete: () => causeText.destroy()
        });
    }

    protected onGameOver(score: number): void {
        // 800ms 後にゲームオーバー画面へ
        this.time.delayedCall(800, () => {
            this.scene.start('GameOver', { score });
        });
    }

    update(_time: number, _delta: number) {
        if (this.pause.isPaused) return; // time stands still; the last frame stays on screen
        this.stepUpdate();
    }

    /** One frame of the run, with `frameDt` set by the caller. */
    protected stepUpdate(): void {
        if (this.gameOver) return;
        this.framePopups = [];

        const dt = this.frameDt;
        this.elapsedMs += dt * 1000;
        const elapsedSec = this.elapsedMs / 1000;
        this.barrier = advanceBarrier(this.barrier, dt);
        this.blastBoost = advanceBlastBoost(this.blastBoost, dt);

        // --- 背景（段階が変わったときだけ下地色を変える。星は流す）---
        const stage = backdropColorOf(elapsedSec);
        if (stage !== this.backdropColor) {
            this.backdropColor = stage;
            this.backdrop.setFillStyle(stage);
        }
        for (const star of this.stars) {
            star.gfx.y = advanceStar(star.gfx.y, star.speed, dt, GAME_HEIGHT);
        }

        // --- プレイヤー移動 ---
        const vel = this.readMoveVelocity();
        const vx = vel.x;
        const vy = vel.y;

        this.px += vx * dt;
        this.py += vy * dt;
        const clamped = clampPosition(this.px, this.py, PLAYER_RADIUS, GAME_WIDTH, GAME_HEIGHT);
        this.px = clamped.x;
        this.py = clamped.y;
        this.playerGfx.setPosition(this.px, this.py);

        // --- 地雷設置 ---
        if (this.consumeMineRequest()) this.tryPlaceMine();

        // --- Items: fall, leave below the screen, get picked up. Ones an explosion drops this frame start next frame ---
        this.updateItems(dt);

        // --- Enemies and bullets (core): spawn, move, fire, remove. A rusher touching the player ends the frame there ---
        const stepped = stepField(this.field, {
            dt, elapsedSec, playerX: this.px, playerY: this.py, rand: Math.random
        }, (enemy) => enemy.kind === 'rush' && rushTouchesPlayer(enemy.x, enemy.y, this.px, this.py) && this.fail('突進 !'));
        this.syncField(stepped.events);
        if (stepped.aborted) return;

        // --- 地雷更新（core）: ages, who is due, touch and chained explosions. The Scene draws what it reports ---
        const mineStep = stepMinefield(this.minefield, this.field, {
            dt, playerX: this.px, playerY: this.py, blastMultiplier: blastRadiusMultiplier(this.blastBoost)
        }, {
            // (touching a mine does nothing while the barrier's grace window runs)
            playerTouchActive: () => !isGraceActive(this.barrier),
            onTouchBurst: (explosions) => {
                this.applyExplosions(explosions);
                return this.fail('地雷 !');
            }
        });
        if (mineStep.aborted) return;
        this.applyExplosions(mineStep.explosions);
        this.updateMineViews();
        if (mineStep.playerHit && this.fail('爆風 !')) return;

        // --- 弾と自機の当たり判定 ---
        for (const b of this.field.bullets) {
            if (circlesOverlap(b.x, b.y, BULLET_RADIUS, this.px, this.py, PLAYER_RADIUS)) {
                if (this.fail('被弾 !')) return;
                break;
            }
        }

        // --- HUD 更新 ---
        this.updateHud(totalScore(this.scoreState, this.elapsedMs));
        this.barrierRing.setPosition(this.px, this.py).setVisible(this.barrier.owned);
        this.playerGfx.setAlpha(graceAlpha(this.barrier.graceElapsed));
    }

    /** The HUD texts; Demo draws no HUD. */
    protected updateHud(score: number): void {
        this.hudText.setText(`SCORE: ${score}`);
        this.mineText.setText(`MINE: ${mineDots(this.mineState.count)}`);
        this.barrierText.setVisible(this.barrier.owned);
        const blastOn = this.blastBoost.elapsed !== null;
        this.blastText.setVisible(blastOn);
        this.blastBarBg.setVisible(blastOn);
        this.blastBar.setVisible(blastOn);
        if (blastOn) this.blastBar.setScale(blastRemainingFraction(this.blastBoost), 1);
    }
}
