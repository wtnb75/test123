import { Geom, Input, Scene, type GameObjects } from 'phaser';
import type { ExampleSentence, GameConfig, KogoEntry, Level } from '../logic/types';
import {
    generateSlots,
    getFullMeaning,
    getPool,
    getLangValue,
    isCorrect,
    createQuestionSequence,
} from '../logic/kogodrop';
import {
    buildRetryPool,
    createRetrySequence,
    recordAnswer,
    type RetryGameData,
} from '../logic/retry';
import {
    getStorage,
    loadRecords,
    recordWordAnswer,
    saveRecords,
    weightFromRecords,
    type WordRecords,
} from '../logic/weakWords';
import { kogoList } from '../data/kogoList';
import { exampleSentences } from '../data/exampleSentences';
import { FLASH_EXAMPLE_FONT_PX, planFlash } from '../logic/flash';
import { SLOT_BOTTOM_MARGIN_PX, SLOT_HEIGHT_PX, tileReadyY } from '../logic/screen';
import { flashWordFontPx, SLOT_FONT_PX, slotFontPx, tileCardSize, tileFontPx } from '../logic/tileCard';
import { initialStreak, recordStreak, type StreakState } from '../logic/streak';
import { applyScreenSize } from './screenSize';
import { RotateGuard } from './rotateGuard';

const FALL_SPEED = 400;
const TILE_START_Y = -80;
const SLOT_HEIGHT = SLOT_HEIGHT_PX;
const SLOT_BOTTOM_MARGIN = SLOT_BOTTOM_MARGIN_PX;
const DROP_ANIM_MS = 140;
const SLOT_COUNT = 4;
/** NEXT / progress text: 20 logical px is 11.5 px on the smallest screen (375 x 550, scale 0.573). */
const HUD_FONT_PX = 20;
const NEXT_CARD_LEFT = 12;
const NEXT_CARD_CENTER_Y = 76;
const FONT_MINCHO = '"Shippori Mincho", serif';
const FONT_SANS = 'sans-serif';

const ADAPTIVE_EVAL_WINDOW = 5;
const ADAPTIVE_UPGRADE_RATE = 0.8;
const ADAPTIVE_DOWNGRADE_RATE = 0.4;
const ADAPTIVE_SLOT_COUNTS = [4, 5, 6] as const;
const ADAPTIVE_TIER_MAX = ADAPTIVE_SLOT_COUNTS.length - 1;

const TILE_STYLES: Record<Level, { fill: number; stroke: number; accent: number; textColor: string }> = {
    basic:    { fill: 0xfdf5e3, stroke: 0xb22222, accent: 0xc8922e, textColor: '#2c1a0e' },
    standard: { fill: 0xeef2f7, stroke: 0x1a3a6b, accent: 0x5882aa, textColor: '#1a2a3a' },
    advanced: { fill: 0xfdf5e3, stroke: 0x6b2d8a, accent: 0xb08020, textColor: '#3a0a3a' },
};

interface SlotView {
    background: GameObjects.Rectangle;
    label: GameObjects.Text;
    deco: GameObjects.Graphics;
}

function toVertical(text: string): string {
    return text.split('').join('\n');
}

function tileDisplayText(value: string, tileLang: string): string {
    if (tileLang === 'en') return value;
    return toVertical(value);
}

export class Game extends Scene {
    private config!: GameConfig;
    private isRetry = false;
    private totalQuestions = 0;
    private questions: KogoEntry[] = [];
    private currentIndex = 0;
    private slots: KogoEntry[] = [];
    private correctCount = 0;
    private streak: StreakState = initialStreak();
    private wrongEntries: KogoEntry[] = [];
    private correctEntries: KogoEntry[] = [];
    private results: boolean[] = [];
    private pool: KogoEntry[] = [];
    private masteredIds = new Set<string>();
    private adaptiveTier = 0;
    private adaptiveSlotCount = SLOT_COUNT;
    private adaptivePool: KogoEntry[] = [];
    private lastTierChangeIndex = 0;
    /** Per-word answer records (docs/spec/weak-words.md): kept in memory and saved after every answer */
    private records: WordRecords = {};
    /** Weights for the question draw; set only in a normal round with the Title toggle on */
    private weightOf?: (entry: KogoEntry) => number;

    private tileContainer!: GameObjects.Container;
    private tileCardGfx!: GameObjects.Graphics;
    private tileTxt!: GameObjects.Text;

    private nextContainer!: GameObjects.Container;
    private nextCardGfx!: GameObjects.Graphics;
    private nextTxt!: GameObjects.Text;

    private progressText!: GameObjects.Text;
    private streakText!: GameObjects.Text;
    private tierNotifyText!: GameObjects.Text;
    private questionSegments: GameObjects.Rectangle[] = [];
    private flashBg!: GameObjects.Graphics;
    private flashWordTxt!: GameObjects.Text;
    private flashMeaningTxt!: GameObjects.Text;
    private flashExampleTxt!: GameObjects.Text;
    private flashComboTxt!: GameObjects.Text;
    private slotViews: SlotView[] = [];

    private currentX = 0;
    private currentY = TILE_START_Y;
    private dragging = false;
    private isEntering = true;
    private isResolving = false;
    private slotRegionTop = 0;
    private tileReadyY = 0;
    private colWidth = 0;
    private tierNotifyTimer?: Phaser.Time.TimerEvent;
    /** The "rotate to portrait" notice (docs/spec.md "画面の大きさ（論理サイズ）"). */
    private rotateGuard!: RotateGuard;
    /** Paused after the rotate notice (also holds the clock and tweens until a resume input). */
    private paused = false;
    private pauseLayer!: GameObjects.Container;

    constructor() {
        super('Game');
    }

    init(data: RetryGameData) {
        const { retryEntries, ...config } = data;
        this.config = config;
        const retry = retryEntries?.length ? retryEntries : undefined;
        this.isRetry = retry !== undefined;
        const ignoreVerified = import.meta.env.VITE_DEV_IGNORE_VERIFIED === 'true';
        this.pool = getPool(kogoList, this.config.difficulty, ignoreVerified, this.config.categories);
        if (retry) this.pool = buildRetryPool(this.pool, retry);
        this.adaptiveTier = 0;
        this.adaptiveSlotCount = SLOT_COUNT;
        this.adaptivePool = [...this.pool];
        this.lastTierChangeIndex = 0;
        this.records = loadRecords(getStorage());
        // the records are read when the weight is asked, so a rebuilt sequence sees the latest answer
        this.weightOf = !retry && this.config.weakWords === true ? weightFromRecords(() => this.records) : undefined;
        this.questions = retry
            ? createRetrySequence(retry)
            : createQuestionSequence(this.pool, this.config.questionCount, Math.random, new Set(), this.weightOf);
        this.totalQuestions = this.questions.length;
        this.correctCount = 0;
        this.streak = initialStreak();
        this.wrongEntries = [];
        this.correctEntries = [];
        this.results = [];
        this.masteredIds = new Set();
        this.currentIndex = 0;
        this.isEntering = true;
        this.isResolving = false;
        this.dragging = false;
    }

    create() {
        this.slotViews = [];
        this.paused = false;
        this.time.paused = false;
        applyScreenSize(this);
        const { width, height } = this.cameras.main;
        this.colWidth = width / SLOT_COUNT;
        this.slotRegionTop = height - SLOT_HEIGHT - SLOT_BOTTOM_MARGIN;
        this.tileReadyY = tileReadyY(this.slotRegionTop);
        this.currentX = width / 2;
        this.currentY = TILE_START_Y;

        this.cameras.main.setBackgroundColor('#1b263b');

        // Progress text "answered/total" at top-right
        this.progressText = this.add.text(width - 12, 2, '', {
            color: '#d7e3fc',
            fontFamily: FONT_SANS,
            fontSize: `${HUD_FONT_PX}px`,
        }).setOrigin(1, 0);

        // Current correct streak — always shown below the progress text
        this.streakText = this.add.text(width - 12, 32, '', {
            color: '#ffd166',
            fontFamily: FONT_SANS,
            fontSize: `${HUD_FONT_PX}px`,
            fontStyle: 'bold',
        }).setOrigin(1, 0);

        // Adaptive difficulty notification
        this.tierNotifyText = this.add.text(width - 12, 76, '', {
            color: '#ffd166',
            fontFamily: FONT_SANS,
            fontSize: '16px',
            fontStyle: 'bold',
            align: 'right',
        }).setOrigin(1, 0.5).setDepth(30).setVisible(false);

        // Segmented gauge: one rect per question
        this.questionSegments = [];
        const segCount = this.totalQuestions;
        const segH = 12;
        const segY = 7;
        const segStartX = 8;
        const segEndX = width - 100;
        const segW = Math.max(4, Math.floor((segEndX - segStartX) / segCount) - 2);
        for (let i = 0; i < segCount; i++) {
            const seg = this.add.rectangle(
                segStartX + i * (segW + 2) + segW / 2,
                segY + segH / 2,
                segW, segH,
                0x333333,
            );
            this.questionSegments.push(seg);
        }

        // NEXT card container
        this.nextCardGfx = this.add.graphics();
        this.nextTxt = this.add.text(0, 0, '', {
            color: '#a8dadc',
            fontFamily: FONT_SANS,
            fontSize: `${HUD_FONT_PX}px`,
            align: 'center',
        }).setOrigin(0.5);
        this.nextContainer = this.add.container(NEXT_CARD_LEFT + 40, NEXT_CARD_CENTER_Y, [this.nextCardGfx, this.nextTxt]);

        // Tile card container
        this.tileCardGfx = this.add.graphics();
        this.tileTxt = this.add.text(0, 0, '', {
            color: '#ffd166',
            fontFamily: FONT_MINCHO,
            fontSize: '28px',
            fontStyle: 'bold',
            align: 'center',
        }).setOrigin(0.5);
        this.tileContainer = this.add.container(this.currentX, this.currentY, [this.tileCardGfx, this.tileTxt]);
        this.tileContainer.setSize(80, 80);
        this.tileContainer.setInteractive(
            new Geom.Rectangle(-40, -40, 80, 80),
            Geom.Rectangle.Contains,
        );

        const slotTop = height - SLOT_HEIGHT - SLOT_BOTTOM_MARGIN;
        for (let i = 0; i < SLOT_COUNT; i++) {
            const x = i * this.colWidth;
            const fillColor = i % 2 === 0 ? 0x415a77 : 0x33415c;
            const bg = this.add.rectangle(x, slotTop, this.colWidth, SLOT_HEIGHT, fillColor)
                .setOrigin(0)
                .setStrokeStyle(1, 0x778da9);
            const deco = this.createSlotDeco(i, x, slotTop);
            const lbl = this.add.text(x + this.colWidth / 2, slotTop + SLOT_HEIGHT / 2, '', {
                align: 'center',
                color: '#f1faee',
                fontFamily: FONT_MINCHO,
                fontSize: `${SLOT_FONT_PX}px`,
                wordWrap: { width: this.colWidth - 8, useAdvancedWrap: true },
            }).setOrigin(0.5);
            this.slotViews.push({ background: bg, deco, label: lbl });
        }

        this.flashBg = this.add.graphics().setDepth(19).setVisible(false);
        this.flashWordTxt = this.add.text(width / 2, 0, '', {
            color: '#80ed99',
            fontFamily: FONT_MINCHO,
            fontSize: '44px',
            fontStyle: 'bold',
            align: 'center',
        }).setOrigin(0.5, 0).setDepth(20).setVisible(false);
        this.flashMeaningTxt = this.add.text(width / 2, 0, '', {
            color: '#d7e3fc',
            fontFamily: FONT_MINCHO,
            fontSize: '20px',
            align: 'center',
            wordWrap: { width: width - 80, useAdvancedWrap: true },
        }).setOrigin(0.5, 0).setDepth(20).setVisible(false);
        this.flashExampleTxt = this.add.text(width / 2, 0, '', {
            color: '#a8dadc',
            fontFamily: FONT_MINCHO,
            fontSize: `${FLASH_EXAMPLE_FONT_PX}px`,
            align: 'center',
            wordWrap: { width: width - 80, useAdvancedWrap: true },
        }).setOrigin(0.5, 0).setDepth(20).setVisible(false);
        this.flashComboTxt = this.add.text(width / 2, 0, '', {
            color: '#ffd166',
            fontFamily: FONT_SANS,
            fontSize: '18px',
            fontStyle: 'bold',
            align: 'center',
        }).setOrigin(0.5, 0).setDepth(20).setVisible(false);

        // Resume wait after the rotate notice (docs/spec.md "画面の大きさ（論理サイズ）").
        const pauseBg = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.6);
        const pauseTitle = this.add.text(width / 2, height / 2 - 30, '一時停止中', {
            color: '#ffffff',
            fontFamily: FONT_SANS,
            fontSize: '36px',
            fontStyle: 'bold',
        }).setOrigin(0.5);
        const pauseHint = this.add.text(width / 2, height / 2 + 30, 'タップ / Space / Enter で再開', {
            color: '#d7e3fc',
            fontFamily: FONT_SANS,
            fontSize: '26px',
            align: 'center',
            wordWrap: { width: width - 40 },
        }).setOrigin(0.5);
        this.pauseLayer = this.add.container(0, 0, [pauseBg, pauseTitle, pauseHint]).setDepth(900).setVisible(false);

        this.buildInputHandlers(width);
        this.updateStreakHud();
        this.startNewTile();
        this.rotateGuard = new RotateGuard(this, (active) => {
            if (active) this.setPaused(true);
        });
        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Game' },
                paused: { get: () => this.paused },
                rotateActive: { get: () => this.rotateGuard.active },
                currentY: { get: () => this.currentY },
                isEntering: { get: () => this.isEntering },
                isResolving: { get: () => this.isResolving },
                answered: { get: () => this.results.length },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
            this.events.once('shutdown', () => {
                delete (window as unknown as Record<string, unknown>).__qa;
            });
        }
    }

    /** Stops the run (clock, tweens, falling tile, input) while the rotate notice is up or until resumed. */
    private setPaused(paused: boolean) {
        this.paused = paused;
        this.time.paused = paused;
        this.dragging = false;
        if (paused) this.tweens.pauseAll();
        else this.tweens.resumeAll();
        this.pauseLayer.setVisible(paused);
    }

    /** A tap / Space / Enter while paused resumes the run and is not an answer. */
    private resume() {
        if (!this.paused || this.rotateGuard.active) return;
        this.setPaused(false);
    }

    private isInputBlocked(): boolean {
        return this.paused || this.rotateGuard.active;
    }

    private drawTileCard(value: string, level: Level, rank: 1 | 2 | 3) {
        const isJapanese = this.config.langMode.tile !== 'en';
        const vertVal = tileDisplayText(value, this.config.langMode.tile);
        const fontSize = `${tileFontPx(value, this.config.langMode.tile)}px`;
        const style = TILE_STYLES[level];

        this.tileTxt.setFontSize(fontSize);
        this.tileTxt.setFontFamily(isJapanese ? FONT_MINCHO : FONT_SANS);
        this.tileTxt.setColor(style.textColor);
        this.tileTxt.setText(vertVal);

        const { width: tw, height: th } = tileCardSize(this.tileTxt.width, this.tileTxt.height, isJapanese);

        this.tileCardGfx.clear();

        // Drop shadow
        this.tileCardGfx.fillStyle(0x000000, 0.18);
        this.tileCardGfx.fillRoundedRect(-tw / 2 + 3, -th / 2 + 3, tw, th, 4);

        // Washi paper background
        this.tileCardGfx.fillStyle(style.fill, 1);
        this.tileCardGfx.fillRoundedRect(-tw / 2, -th / 2, tw, th, 4);

        // Outer colored border (thick — level color)
        this.tileCardGfx.lineStyle(3, style.stroke, 1);
        this.tileCardGfx.strokeRoundedRect(-tw / 2, -th / 2, tw, th, 4);

        // Inner accent border (thin gold/silver line, inset)
        this.tileCardGfx.lineStyle(1, style.accent, 0.75);
        this.tileCardGfx.strokeRoundedRect(-tw / 2 + 5, -th / 2 + 5, tw - 10, th - 10, 2);

        // Corner L-brackets (色紙の四隅押さえ)
        const bsz = 7;
        const bi = 7;
        this.tileCardGfx.lineStyle(1.5, style.accent, 0.9);
        this.tileCardGfx.beginPath();
        this.tileCardGfx.moveTo(-tw / 2 + bi + bsz, -th / 2 + bi);
        this.tileCardGfx.lineTo(-tw / 2 + bi, -th / 2 + bi);
        this.tileCardGfx.lineTo(-tw / 2 + bi, -th / 2 + bi + bsz);
        this.tileCardGfx.strokePath();
        this.tileCardGfx.beginPath();
        this.tileCardGfx.moveTo(tw / 2 - bi - bsz, -th / 2 + bi);
        this.tileCardGfx.lineTo(tw / 2 - bi, -th / 2 + bi);
        this.tileCardGfx.lineTo(tw / 2 - bi, -th / 2 + bi + bsz);
        this.tileCardGfx.strokePath();
        this.tileCardGfx.beginPath();
        this.tileCardGfx.moveTo(-tw / 2 + bi, th / 2 - bi - bsz);
        this.tileCardGfx.lineTo(-tw / 2 + bi, th / 2 - bi);
        this.tileCardGfx.lineTo(-tw / 2 + bi + bsz, th / 2 - bi);
        this.tileCardGfx.strokePath();
        this.tileCardGfx.beginPath();
        this.tileCardGfx.moveTo(tw / 2 - bi - bsz, th / 2 - bi);
        this.tileCardGfx.lineTo(tw / 2 - bi, th / 2 - bi);
        this.tileCardGfx.lineTo(tw / 2 - bi, th / 2 - bi - bsz);
        this.tileCardGfx.strokePath();

        // Rank pips — filled circles for rank, empty for unearned
        const pipR = 3;
        const pipY = th / 2 - 9;
        for (let p = 0; p < 3; p++) {
            const pipX = (p - 1) * 10;
            if (p < rank) {
                this.tileCardGfx.fillStyle(style.stroke, 0.85);
                this.tileCardGfx.fillCircle(pipX, pipY, pipR);
            } else {
                this.tileCardGfx.lineStyle(1, style.stroke, 0.3);
                this.tileCardGfx.strokeCircle(pipX, pipY, pipR);
            }
        }

        this.tileContainer.setSize(tw, th);
        this.tileContainer.setInteractive(
            new Geom.Rectangle(-tw / 2, -th / 2, tw, th),
            Geom.Rectangle.Contains,
        );
    }

    private drawNextCard(value: string) {
        const label = `NEXT\n【${value}】`;
        this.nextTxt.setText(label);

        const tw = Math.max(this.nextTxt.width + 24, 80);
        const th = this.nextTxt.height + 16;
        this.nextContainer.setX(NEXT_CARD_LEFT + tw / 2);

        this.nextCardGfx.clear();
        this.nextCardGfx.fillStyle(0x162032);
        this.nextCardGfx.fillRoundedRect(-tw / 2, -th / 2, tw, th, 8);
        this.nextCardGfx.lineStyle(1, 0x415a77);
        this.nextCardGfx.strokeRoundedRect(-tw / 2, -th / 2, tw, th, 8);
    }

    private buildInputHandlers(width: number) {
        this.input.on('pointerdown', (pointer: Input.Pointer) => {
            if (this.rotateGuard.active) return;
            if (this.paused) {
                this.resume();
                return;
            }
            if (this.isEntering || this.isResolving) return;
            this.dragging = true;
            this.syncPointerX(pointer.x, width);
        });

        this.input.on('pointermove', (pointer: Input.Pointer) => {
            if (this.isInputBlocked() || !this.dragging || this.isResolving) return;
            this.syncPointerX(pointer.x, width);
        });

        this.input.on('pointerup', (pointer: Input.Pointer) => {
            if (this.isInputBlocked() || !this.dragging || this.isResolving) return;
            this.dragging = false;
            this.syncPointerX(pointer.x, width);
            this.confirmDrop();
        });

        this.input.keyboard?.on('keydown-LEFT', () => {
            if (this.isInputBlocked() || this.isEntering || this.isResolving) return;
            const idx = this.getNearestSlotIndex(this.currentX);
            this.currentX = this.getSlotCenter(Math.max(0, idx - 1));
            this.updateHighlight();
        });

        this.input.keyboard?.on('keydown-RIGHT', () => {
            if (this.isInputBlocked() || this.isEntering || this.isResolving) return;
            const idx = this.getNearestSlotIndex(this.currentX);
            this.currentX = this.getSlotCenter(Math.min(this.adaptiveSlotCount - 1, idx + 1));
            this.updateHighlight();
        });

        // Auto-repeat is ignored: holding Space/Enter to resume must not drop a tile once it is ready.
        this.input.keyboard?.on('keydown-SPACE', (event: KeyboardEvent) => {
            if (event.repeat) return;
            if (this.rotateGuard.active) return;
            if (this.paused) {
                this.resume();
                return;
            }
            if (this.isEntering || this.isResolving) return;
            this.confirmDrop();
        });

        this.input.keyboard?.on('keydown-ENTER', (event: KeyboardEvent) => {
            if (event.repeat) return;
            if (this.rotateGuard.active) return;
            if (this.paused) {
                this.resume();
                return;
            }
            if (this.isEntering || this.isResolving) return;
            this.confirmDrop();
        });
    }

    update(_time: number, delta: number) {
        if (this.isInputBlocked() || this.isResolving) return;

        if (this.isEntering) {
            this.currentY += FALL_SPEED * (delta / 1000);
            if (this.currentY >= this.tileReadyY) {
                this.currentY = this.tileReadyY;
                this.isEntering = false;
            }
            this.tileContainer.setPosition(this.currentX, this.currentY);
        }
    }

    private startNewTile() {
        if (this.questions.length === 0) return;

        if (this.slotViews.length !== this.adaptiveSlotCount) {
            this.rebuildSlotViews(this.adaptiveSlotCount);
        }

        const entry = this.questions[this.currentIndex];
        this.slots = generateSlots(entry, this.adaptivePool, this.config.langMode.slot, Math.random, this.adaptiveSlotCount, this.config.langMode.tile);

        for (let i = 0; i < this.adaptiveSlotCount; i++) {
            const slotVal = getLangValue(this.slots[i], this.config.langMode.slot);
            this.slotViews[i].label.setText(slotVal);
            this.slotViews[i].label.setFontSize(`${slotFontPx(slotVal)}px`);
            this.slotViews[i].label.setWordWrapWidth(this.colWidth - 8, true);
            this.slotViews[i].background.setFillStyle(i % 2 === 0 ? 0x415a77 : 0x33415c);
        }

        const nextEntry = this.questions[this.currentIndex + 1];
        const nextVal = nextEntry ? getLangValue(nextEntry, this.config.langMode.tile) : '---';
        this.drawNextCard(nextVal);

        const tileVal = getLangValue(entry, this.config.langMode.tile);
        this.drawTileCard(tileVal, entry.level, entry.rank);

        this.currentX = this.cameras.main.width / 2;
        this.currentY = TILE_START_Y;
        this.tileContainer.setPosition(this.currentX, this.currentY);
        this.tileContainer.setVisible(true);
        this.isEntering = true;
        this.isResolving = false;

        this.updateGauge();
    }

    /**
     * Re-draws the questions after the current one. The entry right after the
     * current one is already shown on the NEXT card, so it is kept as is.
     */
    private rebuildUpcomingQuestions() {
        const keep = this.currentIndex + 2;
        const remaining = this.totalQuestions - keep;
        if (remaining <= 0) return;
        const newSeq = createQuestionSequence(this.adaptivePool, remaining, Math.random, this.masteredIds, this.weightOf);
        this.questions = [...this.questions.slice(0, keep), ...newSeq];
    }

    private updateGauge() {
        const answered = this.results.length;
        this.progressText.setText(`${answered} / ${this.totalQuestions}`);
        for (let i = 0; i < this.questionSegments.length; i++) {
            let color: number;
            if (i < answered) {
                color = this.results[i] ? 0x80ed99 : 0xff6b6b;
            } else {
                color = 0x333333;
            }
            this.questionSegments[i].setFillStyle(color);
        }
    }

    private confirmDrop() {
        if (this.isResolving || this.isEntering) return;
        this.isResolving = true;

        const slotIndex = this.getNearestSlotIndex(this.currentX);
        const targetX = this.getSlotCenter(slotIndex);
        const targetY = this.slotRegionTop + SLOT_HEIGHT / 2;

        this.tweens.add({
            targets: this.tileContainer,
            x: targetX,
            y: targetY,
            duration: DROP_ANIM_MS,
            ease: 'Quad.easeIn',
            onComplete: () => {
                this.commitResult(slotIndex);
            },
        });
    }

    private commitResult(slotIndex: number) {
        const entry = this.questions[this.currentIndex];
        const selected = this.slots[slotIndex];
        const correct = isCorrect(entry, selected, this.config.langMode.slot);

        const record = recordAnswer(
            { wrongEntries: this.wrongEntries, correctEntries: this.correctEntries },
            entry,
            correct,
        );
        this.wrongEntries = record.wrongEntries;
        this.correctEntries = record.correctEntries;
        // recorded before any sequence rebuild below, whatever the toggle says
        this.records = recordWordAnswer(this.records, entry.id, correct);
        saveRecords(getStorage(), this.records);
        if (correct) {
            this.correctCount++;
            this.masteredIds.add(entry.id);
        }
        this.streak = recordStreak(this.streak, correct);
        this.results.push(correct);
        this.evaluateAdaptive();

        if (correct && !this.isRetry) this.rebuildUpcomingQuestions();
        this.updateStreakHud();

        const tileVal = getLangValue(entry, this.config.langMode.tile);
        const fullMeaning = getFullMeaning(entry, this.config.langMode.slot);
        // The example is looked up by the kogo word, whichever language the tile shows.
        const flash = planFlash(correct, entry.word, exampleSentences);

        this.showFlash(correct, tileVal, fullMeaning, this.streak.current, flash.example);
        this.tileContainer.setVisible(false);

        this.currentIndex++;
        this.updateGauge();

        const overlays: GameObjects.Text[] = [];
        if (correct) {
            overlays.push(...this.showSlotFeedback(-1, slotIndex));
        } else {
            const correctSlotIdx = this.slots.findIndex((s) => isCorrect(entry, s, this.config.langMode.slot));
            overlays.push(...this.showSlotFeedback(slotIndex, correctSlotIdx));
        }

        this.time.delayedCall(flash.durationMs, () => {
            this.flashBg.setVisible(false);
            this.flashWordTxt.setVisible(false);
            this.flashMeaningTxt.setVisible(false);
            this.flashExampleTxt.setVisible(false);
            this.flashComboTxt.setVisible(false);
            overlays.forEach((o) => o.destroy());

            if (this.currentIndex >= this.totalQuestions) {
                this.scene.start('Result', {
                    correctCount: this.correctCount,
                    totalCount: this.totalQuestions,
                    wrongEntries: this.wrongEntries,
                    correctEntries: this.correctEntries,
                    maxStreak: this.streak.max,
                    config: this.config,
                    isRetry: this.isRetry,
                });
            } else {
                this.startNewTile();
            }
        });
    }

    private showFlash(
        correct: boolean,
        word: string,
        meaning: string,
        combo: number,
        example?: ExampleSentence
    ) {
        const { width, height } = this.cameras.main;
        const flashCenterY = height * 0.42;
        const gap = 12;
        const exampleGap = 8;
        const comboGap = 6;
        const padX = 28;
        const padY = 18;

        const bonusLine = correct && combo >= 3
            ? combo >= 10 ? `${combo} 連続正解！！！`
                : combo >= 5  ? `${combo} 連続正解！！`
                :               `${combo} 連続正解！`
            : null;

        this.flashWordTxt
            .setFontSize(`${flashWordFontPx(word)}px`)
            .setColor(correct ? '#80ed99' : '#ffadad')
            .setText(word);
        this.flashMeaningTxt.setText(meaning);
        this.flashExampleTxt.setText(example ? `例）${example.sentence}` : '');

        if (bonusLine) {
            this.flashComboTxt.setText(bonusLine);
        }

        const wordH = this.flashWordTxt.height;
        const meaningH = this.flashMeaningTxt.height;
        const exampleH = example ? exampleGap + this.flashExampleTxt.height : 0;
        const comboH = bonusLine ? comboGap + this.flashComboTxt.height : 0;
        const totalH = wordH + gap + meaningH + exampleH + comboH;
        const startY = flashCenterY - totalH / 2;

        let y = startY;
        this.flashWordTxt.setY(y);
        y += wordH + gap;
        this.flashMeaningTxt.setY(y);
        y += meaningH;
        if (example) {
            y += exampleGap;
            this.flashExampleTxt.setY(y);
            y += this.flashExampleTxt.height;
            this.flashExampleTxt.setVisible(true);
        } else {
            this.flashExampleTxt.setVisible(false);
        }
        if (bonusLine) {
            y += comboGap;
            this.flashComboTxt.setY(y);
            this.flashComboTxt.setVisible(true);
        } else {
            this.flashComboTxt.setVisible(false);
        }

        const contentW = Math.max(
            this.flashWordTxt.width,
            this.flashMeaningTxt.width,
            this.flashExampleTxt.width,
            bonusLine ? this.flashComboTxt.width : 0,
        );
        const panelW = Math.min(contentW + padX * 2, width - 24);
        const panelH = totalH + padY * 2;
        const panelX = width / 2 - panelW / 2;
        const panelY = startY - padY;
        const borderColor = !correct ? 0xff6b6b : combo >= 5 ? 0xffd166 : 0x80ed99;

        this.flashBg.clear();
        this.flashBg.fillStyle(0x0d1b2a, 0.95);
        this.flashBg.fillRoundedRect(panelX, panelY, panelW, panelH, 14);
        this.flashBg.lineStyle(2, borderColor, 0.5);
        this.flashBg.strokeRoundedRect(panelX, panelY, panelW, panelH, 14);

        this.flashBg.setVisible(true);
        this.flashWordTxt.setVisible(true);
        this.flashMeaningTxt.setVisible(true);
    }

    private updateStreakHud() {
        this.streakText.setText(`連続正解: ${this.streak.current}`);
    }

    private showSlotFeedback(wrongIdx: number, correctIdx: number): GameObjects.Text[] {
        const { height } = this.cameras.main;
        const slotCenterY = height - SLOT_HEIGHT - SLOT_BOTTOM_MARGIN + SLOT_HEIGHT / 2;
        const isCorrectOnly = wrongIdx < 0;
        const overlays: GameObjects.Text[] = [];

        if (!isCorrectOnly) {
            this.slotViews[wrongIdx].background.setFillStyle(0x5c0000);
            const xText = this.add.text(
                this.getSlotCenter(wrongIdx), slotCenterY, '✗',
                { color: '#ff5555', fontFamily: FONT_SANS, fontSize: '72px', fontStyle: 'bold' }
            ).setOrigin(0.5).setDepth(25).setAlpha(0.9);
            overlays.push(xText);
        }

        if (correctIdx >= 0) {
            this.slotViews[correctIdx].background.setFillStyle(0x004400);
            const checkY = isCorrectOnly ? slotCenterY : slotCenterY - 28;
            const checkSize = isCorrectOnly ? '64px' : '44px';
            const checkText = this.add.text(
                this.getSlotCenter(correctIdx), checkY, '✓',
                { color: '#55ff55', fontFamily: FONT_SANS, fontSize: checkSize, fontStyle: 'bold' }
            ).setOrigin(0.5).setDepth(25);
            overlays.push(checkText);
        }

        return overlays;
    }

    private getSlotCenter(index: number): number {
        return index * this.colWidth + this.colWidth / 2;
    }

    private getNearestSlotIndex(x: number): number {
        return Math.min(this.adaptiveSlotCount - 1, Math.max(0, Math.floor(x / this.colWidth)));
    }

    private syncPointerX(pointerX: number, width: number) {
        this.currentX = Math.min(width - this.colWidth / 2, Math.max(this.colWidth / 2, pointerX));
        if (!this.isResolving) {
            this.tileContainer.setPosition(this.currentX, this.currentY);
        }
        this.updateHighlight();
    }

    private updateHighlight() {
        const activeIdx = this.getNearestSlotIndex(this.currentX);
        for (let i = 0; i < this.adaptiveSlotCount; i++) {
            const fill = i === activeIdx ? 0x778da9 : (i % 2 === 0 ? 0x415a77 : 0x33415c);
            this.slotViews[i].background.setFillStyle(fill);
        }
    }

    private evaluateAdaptive() {
        if (this.isRetry) return;
        if (this.results.length < ADAPTIVE_EVAL_WINDOW) return;
        if (this.results.length < this.lastTierChangeIndex + ADAPTIVE_EVAL_WINDOW) return;
        const recent = this.results.slice(-ADAPTIVE_EVAL_WINDOW);
        const rate = recent.filter(Boolean).length / ADAPTIVE_EVAL_WINDOW;

        if (rate >= ADAPTIVE_UPGRADE_RATE && this.adaptiveTier < ADAPTIVE_TIER_MAX) {
            this.adaptiveTier++;
            this.lastTierChangeIndex = this.results.length;
            this.applyAdaptiveTier(true);
        } else if (rate <= ADAPTIVE_DOWNGRADE_RATE && this.adaptiveTier > 0) {
            this.adaptiveTier--;
            this.lastTierChangeIndex = this.results.length;
            this.applyAdaptiveTier(false);
        }
    }

    private applyAdaptiveTier(upgraded: boolean) {
        this.adaptiveSlotCount = ADAPTIVE_SLOT_COUNTS[this.adaptiveTier];

        const poolDiff = this.config.difficulty === 'easy'
            ? (['easy', 'normal', 'hard'] as const)[this.adaptiveTier]
            : this.config.difficulty === 'normal' && this.adaptiveTier >= 2
                ? 'hard'
                : this.config.difficulty;

        const ignoreVerified = import.meta.env.VITE_DEV_IGNORE_VERIFIED === 'true';
        this.adaptivePool = getPool(kogoList, poolDiff, ignoreVerified, this.config.categories);

        this.rebuildUpcomingQuestions();

        const msg = upgraded
            ? `難易度 UP  スロット ${this.adaptiveSlotCount}個`
            : `難易度 DOWN  スロット ${this.adaptiveSlotCount}個`;
        const color = upgraded ? '#ffd166' : '#a8dadc';
        this.tierNotifyText.setText(msg).setColor(color).setVisible(true);
        this.tierNotifyTimer?.remove();
        this.tierNotifyTimer = this.time.delayedCall(2000, () => { this.tierNotifyText.setVisible(false); });
    }

    private createSlotDeco(i: number, x: number, slotTop: number): GameObjects.Graphics {
        const colWidth = this.colWidth;
        const deco = this.add.graphics();

        // Top accent bar
        deco.fillStyle(i % 2 === 0 ? 0x6b7f99 : 0x5a6e88, 0.6);
        deco.fillRect(x + 1, slotTop, colWidth - 2, 3);

        // Corner bracket decorations (L-shapes at all 4 corners)
        const bsz = 10;
        deco.lineStyle(1.5, 0xa8dadc, 0.45);
        // top-left
        deco.beginPath();
        deco.moveTo(x + bsz, slotTop + 1);
        deco.lineTo(x + 1, slotTop + 1);
        deco.lineTo(x + 1, slotTop + bsz);
        deco.strokePath();
        // top-right
        deco.beginPath();
        deco.moveTo(x + colWidth - bsz, slotTop + 1);
        deco.lineTo(x + colWidth - 1, slotTop + 1);
        deco.lineTo(x + colWidth - 1, slotTop + bsz);
        deco.strokePath();
        // bottom-left
        deco.beginPath();
        deco.moveTo(x + bsz, slotTop + SLOT_HEIGHT - 1);
        deco.lineTo(x + 1, slotTop + SLOT_HEIGHT - 1);
        deco.lineTo(x + 1, slotTop + SLOT_HEIGHT - bsz);
        deco.strokePath();
        // bottom-right
        deco.beginPath();
        deco.moveTo(x + colWidth - bsz, slotTop + SLOT_HEIGHT - 1);
        deco.lineTo(x + colWidth - 1, slotTop + SLOT_HEIGHT - 1);
        deco.lineTo(x + colWidth - 1, slotTop + SLOT_HEIGHT - bsz);
        deco.strokePath();

        return deco;
    }

    private rebuildSlotViews(count: number) {
        this.slotViews.forEach((sv) => {
            sv.background.destroy();
            sv.label.destroy();
            sv.deco.destroy();
        });
        this.slotViews = [];

        const { width, height } = this.cameras.main;
        this.colWidth = width / count;
        const slotTop = height - SLOT_HEIGHT - SLOT_BOTTOM_MARGIN;

        for (let i = 0; i < count; i++) {
            const x = i * this.colWidth;
            const fillColor = i % 2 === 0 ? 0x415a77 : 0x33415c;
            const bg = this.add.rectangle(x, slotTop, this.colWidth, SLOT_HEIGHT, fillColor)
                .setOrigin(0)
                .setStrokeStyle(1, 0x778da9);
            const deco = this.createSlotDeco(i, x, slotTop);
            const lbl = this.add.text(x + this.colWidth / 2, slotTop + SLOT_HEIGHT / 2, '', {
                align: 'center',
                color: '#f1faee',
                fontFamily: FONT_MINCHO,
                fontSize: `${SLOT_FONT_PX}px`,
                wordWrap: { width: this.colWidth - 8, useAdvancedWrap: true },
            }).setOrigin(0.5);
            this.slotViews.push({ background: bg, deco, label: lbl });
        }
    }
}
