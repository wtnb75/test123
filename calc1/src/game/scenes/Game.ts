import { Input, Scene, Scenes } from 'phaser';
import { browserStorage } from 'best-store';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import {
    type Operation,
    type TurnSlot,
    type ProgressState,
    type HistoryEntry,
    ROUND_TIME_MS,
    generateProblem,
    evaluateProgress,
    START_LEVEL,
    handleLossLevelChoice,
    nextReachedLevel,
    levelAfterClear,
    isRoundOpen,
    countUsedMoves,
    loadBest,
    saveBest,
    clearResult,
    type Best,
    type HintMove,
    canUseHint,
    takeHint,
    hintMessage,
    DEV_MAX_LEVEL,
} from '../logic';
import { C, FONT } from '../palette';
import {
    GameClock, PAUSE_DIM_ALPHA, PAUSE_HINT, PAUSE_HINT_COLOR, PAUSE_HINT_OFFSET_Y, PAUSE_HINT_SIZE,
    PAUSE_LAYER_DEPTH, PAUSE_TITLE, PAUSE_TITLE_COLOR, PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE_SIZE, createPause,
} from '../pause';
import {
    BUTTON_HEIGHT, HEADER_TEXT_X, HEADER_TEXT_Y, LEVEL_TEXT_X, RESULT_BUTTON_HEIGHT,
    RESULT_BUTTON_WIDTH, RESULT_BUTTON_X, RESULT_BUTTON_Y, ROW_HEIGHT, rowCenterY, scoreY, statusY, TABLE_TOP,
    TIMER_TEXT_RIGHT_X, TOP_TEXT_SIZE, TOP_TEXT_Y, tableMetrics, VALUE_PAIR_GAP, valuePairScale,
    HINT_BUTTON_WIDTH, HINT_BUTTON_X, HINT_USED_TEXT_X, hintTapArea, type HintTapArea, valueFitScale,
} from '../layout';
import { resolveStage } from 'dev-stage';

/** 'leaving' is set once the player has chosen to go back to `Title`, so no later input reaches this Scene. */
type SceneMode = 'playing' | 'result' | 'leaving';

type RowButton = {
    bg: Phaser.GameObjects.Rectangle;
    txt: Phaser.GameObjects.Text;
    /** Receives taps: the background, or an invisible zone over the expanded hint tap area. */
    hit: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Zone;
};

export class Game extends Scene {
    private level = 1;
    private roundLevel = 1;
    private reachedLevel = 1;
    private initialValue = 0;
    private targetValue = 0;
    private slots: TurnSlot[] = [];
    private progress: ProgressState = { currentValue: 0, won: false, wonAtTurn: null, rows: [] };
    private shortestPath: HistoryEntry[] = [];

    private mode: SceneMode = 'playing';
    private roundWon = false;
    private roundDeadline = 0;
    private timerEvent?: Phaser.Time.TimerEvent;
    private statusPop?: Phaser.Tweens.Tween;
    private swallowNextResultClick = false;
    private pause = createPause();
    private readonly clock = new GameClock();
    private pauseLayer!: Phaser.GameObjects.Container;
    /** The hint taken in this round; null while none has been taken. */
    private hintMove: HintMove | null = null;
    /** Set while the hint button can still be pressed; dimmed once it cannot. */
    private hintButton?: RowButton;

    private levelText!: Phaser.GameObjects.Text;
    private headerText!: Phaser.GameObjects.Text;
    private timerText!: Phaser.GameObjects.Text;
    private statusText!: Phaser.GameObjects.Text;
    private scoreText!: Phaser.GameObjects.Text;
    private hintUsedText!: Phaser.GameObjects.Text;
    private tableObjects: Phaser.GameObjects.GameObject[] = [];
    private actionButtons: RowButton[] = [];

    constructor() {
        super('Game');
    }

    create(data?: { level?: number }): void {
        this.cameras.main.setBackgroundColor(C.BG);
        this.pause = createPause();
        this.clock.reset(this.game.loop.time);
        this.statusPop = undefined;
        this.level = data?.level ?? START_LEVEL;
        this.reachedLevel = this.level;

        const height = this.scale.height;
        const topFont = `${TOP_TEXT_SIZE}px`;
        this.levelText = this.add.text(LEVEL_TEXT_X, TOP_TEXT_Y, '', { fontFamily: FONT, fontSize: topFont, color: C.SUB });
        this.headerText = this.add.text(HEADER_TEXT_X, HEADER_TEXT_Y, '', {
            fontFamily: FONT,
            fontSize: topFont,
            color: C.TEXT,
            align: 'center',
        }).setOrigin(0.5, 0);
        this.timerText = this.add.text(TIMER_TEXT_RIGHT_X, TOP_TEXT_Y, '', { fontFamily: FONT, fontSize: topFont, color: C.TIMER_OK })
            .setOrigin(1, 0);
        this.statusText = this.add.text(240, statusY(height), '', {
            fontFamily: FONT,
            fontSize: '22px',
            color: C.TEXT,
            align: 'center',
        }).setOrigin(0.5);
        // The score and best line on a clear result, under the status text (shown only after a clear).
        this.scoreText = this.add.text(240, scoreY(height), '', {
            fontFamily: FONT,
            fontSize: '25px',
            color: C.TEXT,
            align: 'center',
        }).setOrigin(0.5);

        this.hintUsedText = this.add.text(HINT_USED_TEXT_X, TOP_TEXT_Y, '', { fontFamily: FONT, fontSize: topFont, color: C.TEXT })
            .setOrigin(0.5, 0);

        this.createPauseLayer();
        this.setupInputHandlers();
        this.startRound();
        this.events.on(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
    }

    /**
     * Runs before the Scene's Clock ticks, so a pause applies on its first frame (no timer tick happens
     * while paused) and a running tick sees this frame's time.
     */
    private readonly onPreUpdate = (time: number, delta: number): void => {
        const wasPaused = this.pause.isPaused;
        this.pause.frame(delta);
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        this.clock.tick(time, !paused);
        if (this.timerEvent) this.timerEvent.paused = paused;
        if (this.pause.pausedThisFrame) this.onPauseStart();
        if (wasPaused && !paused) this.onPauseEnd();
        if (wasPaused !== paused) this.refreshHeader();
    };

    /** The veil: a dark layer with the title and the hint, fixed to the logical screen. */
    private createPauseLayer(): void {
        const width = this.scale.width;
        const height = this.scale.height;
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: width / 2,
            y: height / 2 + offsetY,
            text: content,
            style: { fontFamily: FONT, fontSize: `${fontSize}px`, color, align: 'center' as const },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: text(PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE, PAUSE_TITLE_SIZE, PAUSE_TITLE_COLOR),
            hint: text(PAUSE_HINT_OFFSET_Y, PAUSE_HINT, PAUSE_HINT_SIZE, PAUSE_HINT_COLOR),
        });
    }

    /**
     * Stops the time-based effects: the status pop is paused on its own (pausing the whole TweenManager
     * freezes its wall clock, so the pop would jump ahead by the paused time on resume) and the result
     * flash/shake is cut.
     */
    private onPauseStart(): void {
        this.statusPop?.pause();
        this.cameras.main.flashEffect.reset();
        this.cameras.main.shakeEffect.reset();
    }

    private onPauseEnd(): void {
        this.statusPop?.resume();
    }

    private startRound(): void {
        this.stopTimer();
        this.clearTable();
        this.clearActionButtons();

        this.mode = 'playing';
        this.roundWon = false;
        this.swallowNextResultClick = false;
        this.shortestPath = [];
        this.hintMove = null;
        this.roundLevel = this.level;

        const problem = generateProblem(this.level);
        this.initialValue = problem.initialValue;
        this.targetValue = problem.targetValue;
        this.slots = problem.slots;
        this.shortestPath = problem.shortestPath;

        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.roundDeadline = this.clock.nowMs + ROUND_TIME_MS;
        this.timerEvent = this.time.addEvent({
            delay: 50,
            callback: () => this.tickTimer(),
            loop: true,
        });

        this.createHintButton();
        this.refreshHeader();
        this.renderTable();
        this.statusText.setFontSize(22).setText('').setColor(C.TEXT);
        this.scoreText.setText('');
        this.hintUsedText.setText('');
    }

    private createHintButton(): void {
        const tap = hintTapArea(window.innerWidth, window.innerHeight, this.fitScale());
        const expanded = tap.x !== HINT_BUTTON_X || tap.y !== RESULT_BUTTON_Y
            || tap.width !== HINT_BUTTON_WIDTH || tap.height !== RESULT_BUTTON_HEIGHT;
        this.hintButton = this.createActionButton(
            HINT_BUTTON_X,
            RESULT_BUTTON_Y,
            HINT_BUTTON_WIDTH,
            RESULT_BUTTON_HEIGHT,
            'ヒント\n-10秒',
            () => this.onHint(),
            expanded ? tap : undefined,
        );
        this.hintButton.txt.setAlign('center');
        this.actionButtons.push(this.hintButton);
    }

    /**
     * CSS px per logical px of the canvas as Phaser actually lays it out. It differs from the window
     * ratio with safe-area padding, or when the logical height fixed at startup no longer matches a rotation.
     */
    private fitScale(): number | undefined {
        const { x, y } = this.scale.displayScale;
        if (!(x > 0) || !(y > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
        return Math.min(1 / x, 1 / y);
    }

    /** Dims the hint button once it cannot be used (already used, or too little time left). */
    private refreshHintButton(restMs: number): void {
        const used = this.hintMove !== null;
        if (!this.hintButton || canUseHint(restMs, used)) return;
        // Reset the hand cursor only after a press: an automatic dimming must not clear it over another button.
        this.hintButton.bg.setFillStyle(C.DISABLED);
        this.hintButton.hit.disableInteractive(used);
        this.hintButton.txt.setColor('#64748b');
        this.hintButton = undefined;
    }

    private onHint(): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        const nowMs = this.clock.nowMs;
        const hint = takeHint({
            nowMs,
            deadlineMs: this.roundDeadline,
            used: this.hintMove !== null,
            initial: this.initialValue,
            target: this.targetValue,
            slots: this.slots,
        });
        if (!hint) return;

        this.hintMove = hint.move;
        this.roundDeadline = hint.deadlineMs;
        this.statusText.setFontSize(25).setText(hintMessage(hint.move));
        this.refreshHeader();
        this.renderTable();
    }

    private refreshHeader(): void {
        const shownLevel = this.mode === 'result' ? this.roundLevel : this.level;
        this.levelText.setText(`Lv. ${shownLevel}`);
        this.headerText.setText(`目標: ${this.targetValue}  初期値: ${this.initialValue}  現在値: ${this.progress.currentValue}`);

        const restMs = Math.max(0, this.roundDeadline - this.clock.nowMs);

        if (import.meta.env.DEV) {
            // QA only: the time left in the round (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Game', mode: this.mode, level: this.level, stage: this.level, restMs, paused: this.pause.isPaused,
                gotoStage: (n: unknown) => {
                    const level = resolveStage(n, DEV_MAX_LEVEL);
                    if (level !== null) this.scene.restart({ level });
                },
            };
        }
        const restSec = (restMs / 1000).toFixed(1);
        this.refreshHintButton(restMs);
        const color = restMs <= 10000 ? C.TIMER_WARN : C.TIMER_OK;
        this.timerText.setText(`残り ${restSec} 秒`).setColor(color);
    }

    private tickTimer(): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        this.refreshHeader();

        if (!isRoundOpen(this.clock.nowMs, this.roundDeadline)) {
            this.finalizeRound(false);
        }
    }

    private onSelect(turnIndex: number, selected: Operation | null): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        if (!isRoundOpen(this.clock.nowMs, this.roundDeadline)) return;

        this.slots[turnIndex].selected = selected;
        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.refreshHeader();
        this.renderTable();

        if (this.progress.won) {
            this.finalizeRound(true);
        }
    }

    private finalizeRound(triggeredByPointer: boolean): void {
        if (this.mode !== 'playing') return;
        this.stopTimer();
        this.swallowNextResultClick = triggeredByPointer;

        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.roundWon = this.progress.won;
        this.statusText.setFontSize(22);
        this.hintUsedText.setText(this.hintMove ? 'ヒント使用' : '');

        if (this.roundWon) {
            this.level = levelAfterClear(this.level);
            this.reachedLevel = nextReachedLevel(this.reachedLevel, this.level);
            this.statusText
                .setText('クリア - クリックで次へ')
                .setColor(C.WIN);
            this.scoreText.setText(this.scoreLine());
        } else {
            this.statusText
                .setText('ゲームオーバー - 最初から / クリックで続き')
                .setColor(C.LOSE);
        }

        this.mode = 'result';
        this.clearActionButtons();
        this.renderTable();
        this.actionButtons.push(
            this.createActionButton(
                RESULT_BUTTON_X,
                RESULT_BUTTON_Y,
                RESULT_BUTTON_WIDTH,
                RESULT_BUTTON_HEIGHT,
                this.roundWon ? 'TITLE' : '最初から',
                () => this.goToTitleFromResult(),
            ),
        );
        this.playResultEffect(this.roundWon);
        this.refreshHeader();
    }

    /** Score of this clear and the best, computed at the moment of the win (docs/spec.md: スコア条件). */
    private scoreLine(): string {
        const usedMoves = countUsedMoves(this.slots, this.progress.wonAtTurn ?? this.slots.length);
        const storage = browserStorage();
        const { score, shownBest } = clearResult({
            remainingMs: this.roundDeadline - this.clock.nowMs,
            maxMoves: this.slots.length,
            usedMoves,
            clearedLevel: this.roundLevel,
            stored: loadBest(storage),
            save: (best) => saveBest(best, storage),
        });
        const bestText = shownBest ? this.formatBest(shownBest) : 'ベスト —';
        return `スコア ${score} / ${bestText}`;
    }

    private formatBest(best: Best): string {
        return `ベスト ${best.label} / ${best.score}`;
    }

    private playResultEffect(won: boolean): void {
        const rgb = won ? { r: 34, g: 197, b: 94 } : { r: 239, g: 68, b: 68 };
        this.cameras.main.flash(220, rgb.r, rgb.g, rgb.b, false);
        this.cameras.main.shake(won ? 140 : 220, won ? 0.0025 : 0.0055, false);

        this.statusPop = this.tweens.add({
            targets: this.statusText,
            scaleX: { from: 1, to: 1.08 },
            scaleY: { from: 1, to: 1.08 },
            duration: 140,
            yoyo: true,
            repeat: 2,
            onComplete: () => {
                this.statusPop = undefined;
            },
        });
    }

    private createActionButton(
        x: number,
        y: number,
        w: number,
        h: number,
        label: string,
        onClick: () => void,
        tap?: HintTapArea,
    ): RowButton {
        const bg = this.add.rectangle(x, y, w, h, C.BTN).setDepth(5000);
        const txt = this.add.text(x, y, label, {
            fontFamily: FONT,
            fontSize: '22px',
            color: '#f8fafc',
        }).setOrigin(0.5).setDepth(5001);
        const hit: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Zone = tap
            ? this.add.zone(tap.x, tap.y, tap.width, tap.height).setDepth(4999)
            : bg;
        hit.setInteractive({ useHandCursor: true }).on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, e: Phaser.Types.Input.EventData) => {
            e.stopPropagation();
            if (!this.pause.acceptPointerDown()) return;
            onClick();
        });
        return { bg, txt, hit };
    }

    private renderTable(): void {
        this.clearTable();
        // Portrait layout: keep each row single-line for readability.
        const showShortest = this.mode === 'result';
        const metrics = tableMetrics(showShortest ? 'result' : 'play');
        const btnCenters = metrics.buttonCenters;
        const btnW = metrics.buttonWidth;
        const btnH = BUTTON_HEIGHT;
        const historyX = metrics.valueX;

        const panelH = this.slots.length * ROW_HEIGHT;
        this.tableObjects.push(this.add.rectangle(240, TABLE_TOP + panelH / 2, 476, panelH, C.PANEL));

        this.slots.forEach((slot, i) => {
            const y = rowCenterY(i);
            const bgColor = i % 2 === 0 ? C.PANEL_ALT : C.PANEL;
            this.tableObjects.push(this.add.rectangle(240, y, 472, ROW_HEIGHT - 2, bgColor));

            const rowProgress = this.progress.rows[i];
            const interactive = this.mode === 'playing' && !rowProgress.isAutoSkip;
            const optionsWithSkip: Array<Operation | null> = [...slot.options, null];
            const shortestEntry = showShortest ? (this.shortestPath[i] ?? null) : null;
            const shortestValue = shortestEntry ? String(shortestEntry.resultValue) : '—';

            optionsWithSkip.forEach((op, idx) => {
                const x = btnCenters[idx];
                const selected = slot.selected?.label === op?.label || (slot.selected === null && op === null);
                const isShortestPick = showShortest && shortestEntry !== null
                    && ((shortestEntry.operation === null && op === null)
                        || shortestEntry.operation?.label === op?.label);
                const baseColor = op === null ? C.SKIP : C.UNSELECTED;
                let fill: number = selected ? C.SELECTED : baseColor;
                if (isShortestPick) {
                    fill = C.SHORTEST;
                }
                if (rowProgress.isAutoSkip && this.mode === 'playing') {
                    fill = C.DISABLED;
                }

                const bg = this.add.rectangle(x, y, btnW, btnH, fill);
                this.tableObjects.push(bg);
                const isHint = this.hintMove?.turnIndex === i && this.hintMove.operation?.label === op?.label;
                if (this.mode === 'playing' && isHint) {
                    bg.setStrokeStyle(4, C.HINT);
                }

                const txt = this.add.text(x, y, op?.label ?? '-', {
                    fontFamily: FONT,
                    fontSize: '25px',
                    color: (rowProgress.isAutoSkip && this.mode === 'playing') ? '#64748b' : '#f8fafc',
                }).setOrigin(0.5);
                this.tableObjects.push(txt);

                if (interactive) {
                    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
                        if (!this.pause.acceptPointerDown()) return;
                        this.onSelect(i, op);
                    });
                }
            });

            const historyText = this.add.text(historyX, y, `${rowProgress.value}`, {
                fontFamily: FONT,
                fontSize: '28px',
                color: C.TEXT,
            }).setOrigin(0, 0.5);
            this.tableObjects.push(historyText);
            if (showShortest) {
                const shortestText = this.add.text(0, y, `${shortestValue}`, {
                    fontFamily: FONT,
                    fontSize: '30px',
                    color: '#16a34a',
                }).setOrigin(0, 0.5);
                // Shrink both values by the same factor only when the pair is wider than the column.
                const scale = valuePairScale(historyText.width, shortestText.width);
                historyText.setScale(scale);
                shortestText.setScale(scale).setX(historyX + historyText.width * scale + VALUE_PAIR_GAP);
                this.tableObjects.push(shortestText);
            } else {
                // A single large value (e.g. a six-digit square) must stay inside the row (docs/spec.md: 盤面の幾何).
                historyText.setScale(valueFitScale(historyText.width, metrics.valueRight - historyX));
            }
        });
    }

    private clearTable(): void {
        this.tableObjects.forEach((obj) => obj.destroy());
        this.tableObjects = [];
    }

    private clearActionButtons(): void {
        this.actionButtons.forEach((btn) => {
            btn.bg.destroy();
            btn.txt.destroy();
            if (btn.hit !== btn.bg) btn.hit.destroy();
        });
        this.actionButtons = [];
        this.hintButton = undefined;
    }

    private stopTimer(): void {
        this.timerEvent?.remove();
        this.timerEvent = undefined;
    }

    /** Back to `Title` from a result screen. A loss restarts from Lv.1. */
    private goToTitleFromResult(): void {
        if (this.mode !== 'result') return;
        if (!this.roundWon) {
            this.level = handleLossLevelChoice(this.level, 'restart');
        }
        this.mode = 'leaving';
        this.stopTimer();
        this.scene.start('Title');
    }

    /** Input listeners are registered once here and released on shutdown (AGENTS.md 4.2). */
    private setupInputHandlers(): void {
        const keyboard = this.input.keyboard;
        this.input.on('pointerdown', this.onResultPointerDown);
        keyboard?.on('keydown', this.onGameKeyDown);
        this.events.once('shutdown', () => {
            this.events.off(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
            this.input.off('pointerdown', this.onResultPointerDown);
            keyboard?.off('keydown', this.onGameKeyDown);
            // The shapes were destroyed with the Scene; forget them so the next start does not touch them.
            this.tableObjects = [];
            this.actionButtons = [];
            this.hintButton = undefined;
            this.timerEvent = undefined;
            this.statusPop = undefined;
        });
        bindPauseTriggers(this, this.pause);
    }

    /** A key starts or resumes only through the pause check; `T` returns to Title from a result screen. */
    private readonly onGameKeyDown = (event: KeyboardEvent): void => {
        if (!this.pause.acceptKeyDown(event.keyCode, event.repeat)) return;
        if (event.keyCode === Input.Keyboard.KeyCodes.T) this.goToTitleFromResult();
    };

    private readonly onResultPointerDown = (): void => {
        if (!this.pause.acceptPointerDown()) return;
        if (this.mode !== 'result') return;
        if (this.swallowNextResultClick) {
            this.swallowNextResultClick = false;
            return;
        }

        if (this.roundWon) {
            this.startRound();
            return;
        }

        this.level = handleLossLevelChoice(this.reachedLevel, 'continue');
        this.startRound();
    };
}
