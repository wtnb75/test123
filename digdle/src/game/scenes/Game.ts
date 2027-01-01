import { onKeyDown } from 'input';
import { Scene, type GameObjects, type Time, type Tweens } from 'phaser';
import {
    CELL_FILL, CELL_FONT_FAMILY, CELL_LABEL_COLOR, CELL_STROKE, CELL_STROKE_WIDTH, cellLabelSize, COLORS
} from '../logic/boardStyle';
import { dailyDateKey, dropsDailyResultRepeat, getDailyStorage, loadDailyRound } from '../logic/daily';
import { applyGuess, createGame } from '../logic/game';
import {
    computeGameLayout, computeToastPlacement, pickToastFontSize, TOAST_FONT_SIZE, TOAST_PADDING_Y, toastBoxWidth,
    type LayoutMetrics
} from '../logic/gameLayout';
import { getBestStreakStore, recordFinishedRound } from '../logic/bestStreak';
import { candidateLineShown, candidateLineText, countCandidates } from '../logic/candidates';
import { validationMessage } from '../logic/locale';
import { getSharedPrimeMap } from '../logic/primes';
import { createRevealGate, FLIP_MS, revealPlan } from '../logic/reveal';
import { candidatesFromData, isDigitOption, modeFromData, titleDataFromGame } from '../logic/selectLayout';
import {
    getEntry, getStatsStorage, pressClear, shouldRecordRound, statsLines, statsParts, STATS_CLEAR_CONFIRM_MS
} from '../logic/stats';
import {
    computeStatsLayout, STATS_CLEAR_FONT_PX, STATS_FONT_PX, STATS_PENDING_FONT_PX, STATS_PENDING_PADDING
} from '../logic/statsLayout';
import { copyToClipboard, shareText } from '../logic/shareText';
import type {
    DigitOption, DigitStatus, GameMode, GameStartData, RoundState, TitleData, TitleMode
} from '../types';
import {
    BACKGROUND_COLOR, createButton, createHomeIcon, createReselectIcon, createText, detectLocale, translate,
    type Locale, type TextKey
} from './ui';

/** How long the "could not copy" note stays on the copy button (the same time as the input note). */
const COPY_FAILED_MS = 2200;
/** The "あと n 個" candidate line: 16 px in the notice strip (docs/spec.md, パラメータ表 `candidateLine`). */
const CANDIDATE_LINE_FONT_SIZE = 16;
const CANDIDATE_LINE_COLOR = '#e5e7eb';

type UiPhase = 'playing' | 'won' | 'lost';

interface BoardCell {
    box: GameObjects.Rectangle;
    label: GameObjects.Text;
}

const KEY_PRIORITY: Record<DigitStatus, number> = {
    gray: 1,
    yellow: 2,
    green: 3
};

export class Game extends Scene {
    private phase: UiPhase = 'playing';
    private gameApi = createGame({ primeMap: getSharedPrimeMap() });
    private round: RoundState | null = null;
    private selectedMode: TitleMode = 'normal';
    /** Set for a daily round: the date it was started on (fixed for the round) and its digit count. */
    private daily: { dateKey: string; digits: DigitOption } | null = null;
    private currentGuess = '';
    /** Locks input while the new row's colours flip in (spec: 判定のめくれ). */
    private revealGate = createRevealGate();
    /** The row that is being revealed: its cells show the digits without colours until each one flips. */
    private revealRow: number | null = null;
    /** The tweens of the running reveal (one per digit). */
    private revealTweens: Tweens.Tween[] = [];
    private uiObjects: GameObjects.GameObject[] = [];
    private endUiObjects: GameObjects.GameObject[] = [];
    private boardCells: BoardCell[][] = [];
    private toastText: GameObjects.Text | null = null;
    private toastBg: GameObjects.Rectangle | null = null;
    private toastTimer: Time.TimerEvent | null = null;
    private toastMaxWidth = 0;
    /** The "あと n 個" line, drawn in the notice strip (hidden while a notice is up, never on the result). */
    private candidateText: GameObjects.Text | null = null;
    /** The 💡 state handed over by the Title: when on, normal and hard rounds show the candidate-count line. */
    private candidates = false;
    /** The answer of the round before this one: the next answer is never it, so the count leaves it out. */
    private previousAnswer: string | null = null;
    private keyBoxes = new Map<string, GameObjects.Rectangle>();
    private keyStatus = new Map<string, DigitStatus>();
    private keyboardObjects: GameObjects.GameObject[] = [];
    private layout: LayoutMetrics | null = null;
    private endClickOverlay: GameObjects.Rectangle | null = null;
    private locale: Locale = 'ja';
    private startDigits: DigitOption | null = null;
    private startedAt = 0;
    /** The time of the first press of "clear stats" that waits for its second press. */
    private clearArmedAt: number | null = null;
    private clearTimer: Time.TimerEvent | null = null;
    private readonly onResize = (): void => {
        this.relayoutCurrentPhase();
    };

    constructor() {
        super('Game');
    }

    init(data?: Partial<GameStartData>): void {
        this.selectedMode = modeFromData(data);
        this.candidates = candidatesFromData(data);
        this.previousAnswer = null;
        this.startDigits = isDigitOption(data?.digits) ? data.digits : null;
        this.phase = 'playing';
        this.round = null;
        this.daily = null;
        this.currentGuess = '';
        this.revealGate = createRevealGate();
        this.revealRow = null;
        this.revealTweens = [];
        this.uiObjects = [];
        this.endUiObjects = [];
        this.boardCells = [];
        this.toastText = null;
        this.toastBg = null;
        this.candidateText = null;
        this.toastTimer = null;
        this.keyBoxes.clear();
        this.keyStatus.clear();
        this.keyboardObjects = [];
        this.layout = null;
        this.endClickOverlay = null;
        this.clearArmedAt = null;
        this.clearTimer = null;
    }

    create(): void {
        if (this.startDigits === null) {
            this.goToTitle();
            return;
        }

        this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
        this.locale = detectLocale();
        this.startedAt = typeof performance !== 'undefined' ? performance.now() : 0;

        this.registerKeyboard();
        this.scale.on('resize', this.onResize);

        this.events.once('shutdown', () => {
            this.scale.off('resize', this.onResize);
        });

        if (this.selectedMode === 'daily') {
            this.startDailyRound(this.startDigits);
        } else {
            this.startRound(this.startDigits);
        }
    }

    /** Auto-repeat stays normal input during play; the daily result drops it itself (docs/spec.md "操作仕様"). */
    private registerKeyboard(): void {
        onKeyDown(this, (_key, event) => this.handleKeyDown(event), { allowRepeat: true });
    }

    /** Ignores the key press that started this Scene, so it is not typed into the board. */
    private readonly handleKeyDown = (event: KeyboardEvent): void => {
        if (event.timeStamp < this.startedAt) {
            return;
        }

        // A held key must not skip a daily result (it is the last screen and there is no next round).
        if (dropsDailyResultRepeat(event.repeat, this.daily !== null, this.phase)) {
            return;
        }

        this.onPhysicalKey(event.key);
    };

    private onPhysicalKey(key: string): void {
        if (this.phase === 'won' || this.phase === 'lost') {
            this.beginNextRoundFromTrigger();
            return;
        }

        if (key === 'Backspace') {
            this.handleToken('backspace');
            return;
        }

        if (key === 'Enter') {
            this.handleToken('enter');
            return;
        }

        if (/^\d$/.test(key)) {
            this.handleToken(key);
        }
    }

    private onVirtualKey(token: string): void {
        if (this.phase === 'won' || this.phase === 'lost') {
            this.beginNextRoundFromTrigger();
            return;
        }

        this.handleToken(token);
    }

    private relayoutCurrentPhase(): void {
        if (!this.round) {
            return;
        }

        this.finishReveal();

        this.cleanupMainUi();
        this.clearEndUi();
        this.buildPlayUi();
        this.refreshUi();
        this.showEndUiForPhase();
    }

    private showEndUiForPhase(): void {
        if (this.phase === 'won') {
            this.showEndUi(this.t('clear'));
        } else if (this.phase === 'lost') {
            this.showEndUi(this.t('gameOver'));
        }
    }

    private startRound(digits: number, previousAnswer?: string): void {
        const mode: GameMode = this.selectedMode === 'hard' ? 'hard' : 'normal';

        this.round = this.gameApi.createRound(digits, mode, previousAnswer);
        this.previousAnswer = previousAnswer ?? null;
        this.phase = 'playing';
        this.currentGuess = '';
        this.keyStatus.clear();

        this.cleanupMainUi();
        this.clearEndUi();
        this.buildPlayUi();
        this.refreshUi();
    }

    /** Today's round for `digits`, with the guesses saved earlier played back (a finished round opens as a result). */
    private startDailyRound(digits: DigitOption): void {
        const dateKey = dailyDateKey(new Date());

        this.daily = { dateKey, digits };
        this.round = loadDailyRound(getDailyStorage(), getSharedPrimeMap(), dateKey, digits);
        this.phase = this.round.status;
        this.currentGuess = '';
        this.keyStatus.clear();
        for (const { guess, colors } of this.round.history) {
            this.updateKeyStatus(guess, colors);
        }

        this.cleanupMainUi();
        this.clearEndUi();
        this.buildPlayUi();
        this.refreshUi();
        this.showEndUiForPhase();
    }

    private beginNextRoundFromTrigger(): void {
        if (this.daily !== null) {
            // The daily is once a day: after the result the only way on is the Title.
            this.goToTitle();
            return;
        }

        if (!this.round) {
            this.goToTitle();
            return;
        }
        const previous = this.round.answer;
        const digits = this.round.n;
        this.startRound(digits, previous);
    }

    private buildPlayUi(): void {
        if (!this.round) {
            return;
        }

        this.layout = computeGameLayout(
            this.scale.gameSize.width, this.scale.gameSize.height, this.round.attemptLimit, this.round.n
        );
        this.buildVerticalTitle();
        this.buildTopIcons();
        this.createToastUi();

        this.buildBoard(this.round.attemptLimit, this.round.n);
        this.buildVirtualKeyboard();
    }

    private createToastUi(): void {
        if (!this.layout) {
            return;
        }

        // The notice sits in the strip above the board, so it never covers a row or a key.
        const placement = computeToastPlacement(this.layout.width);
        this.toastMaxWidth = placement.maxBoxWidth;

        this.toastBg = this.add.rectangle(placement.centerX, placement.centerY, 10, 10, 0x0b1220, 0.92)
            .setOrigin(0.5, 0.5)
            .setVisible(false)
            .setDepth(1200);
        this.toastText = this.add.text(placement.centerX, placement.centerY, '', {
            fontFamily: 'sans-serif',
            fontSize: TOAST_FONT_SIZE,
            color: '#fca5a5',
            align: 'center',
            // Advanced wrap also breaks inside a long run with no spaces (Japanese messages).
            wordWrap: { width: placement.textWidth, useAdvancedWrap: true }
        }).setOrigin(0.5, 0.5)
            .setVisible(false)
            .setDepth(1201);

        // The candidate line shares the notice's place: it is drawn only while no notice is up (see refreshCandidateLine).
        this.candidateText = this.add.text(placement.centerX, placement.centerY, '', {
            fontFamily: 'sans-serif',
            fontSize: CANDIDATE_LINE_FONT_SIZE,
            color: CANDIDATE_LINE_COLOR
        }).setOrigin(0.5, 0.5)
            .setVisible(false)
            .setDepth(1201);

        this.uiObjects.push(this.toastBg, this.toastText, this.candidateText);
    }

    private showToast(message: string, duration = 2200): void {
        if (!this.toastText || !this.toastBg) {
            return;
        }

        this.toastText.setText(message);
        this.toastText.setColor('#fca5a5');
        this.toastText.setVisible(true);
        this.candidateText?.setVisible(false);

        const text = this.toastText;
        const fontSize = pickToastFontSize((size) => {
            text.setFontSize(size);
            return text.getBounds().height + TOAST_PADDING_Y * 2;
        });
        text.setFontSize(fontSize);

        const bounds = text.getBounds();
        this.toastBg.setSize(
            toastBoxWidth(bounds.width, this.toastMaxWidth),
            bounds.height + TOAST_PADDING_Y * 2
        );
        this.toastBg.setVisible(true);

        if (this.toastTimer) {
            this.toastTimer.destroy();
            this.toastTimer = null;
        }

        this.toastTimer = this.time.delayedCall(duration, () => {
            this.hideToast();
            this.refreshCandidateLine();
        });
    }

    private hideToast(): void {
        this.toastText?.setVisible(false);
        this.toastBg?.setVisible(false);
        if (this.toastTimer) {
            this.toastTimer.destroy();
            this.toastTimer = null;
        }
    }

    /**
     * Shows "あと n 個" when the candidate line applies (see candidateLineShown): normal or hard, with the 💡 on,
     * a judgement made in this round, no notice up, and the round still in progress. Callers refresh it after a
     * round or notice change (refreshUi, and the notice's own timer), so a guess is counted once.
     */
    private refreshCandidateLine(): void {
        if (!this.candidateText) {
            return;
        }

        const round = this.round;
        const shown = round !== null && candidateLineShown({
            candidates: this.candidates,
            daily: this.daily !== null,
            phase: this.phase,
            historyLength: round?.history.length ?? 0,
            noticeShown: this.toastBg?.visible === true
        });

        if (!shown) {
            this.candidateText.setVisible(false);
            return;
        }

        const count = countCandidates(this.gameApi.primeMap[round.n] ?? [], round.history, this.previousAnswer ?? undefined);
        this.candidateText.setText(candidateLineText(count, this.locale)).setVisible(true);
    }

    private buildTopIcons(): void {
        createHomeIcon(this, this.uiObjects);
        createReselectIcon(this, this.scale.gameSize.width, () => this.goToTitle(), this.uiObjects);
    }

    /** Back to the Title; the selected mode and the 💡 state are handed over so both stay as the player left them. */
    private goToTitle(): void {
        const data: TitleData = titleDataFromGame(this.selectedMode, this.candidates);
        this.scene.start('Title', data);
    }

    private buildVerticalTitle(): void {
        if (!this.layout) {
            return;
        }

        const title = this.add.text(this.layout.leftTitleX, this.layout.leftTitleY, 'digdle', {
            fontFamily: 'serif',
            fontSize: 34,
            color: '#f9fafb',
            align: 'center',
            lineSpacing: 2
        }).setOrigin(0.5).setAngle(90);

        this.uiObjects.push(title);
    }

    private buildBoard(rows: number, cols: number): void {
        this.boardCells = [];

        if (!this.layout) {
            return;
        }

        const cellSize = this.layout.boardCellSize;
        const gap = this.layout.boardGap;
        const startX = this.layout.boardStartX;
        const startY = this.layout.boardStartY;

        const labelSize = cellLabelSize(cellSize);

        for (let row = 0; row < rows; row += 1) {
            const rowCells: BoardCell[] = [];
            for (let col = 0; col < cols; col += 1) {
                const x = startX + col * (cellSize + gap);
                const y = startY + row * (cellSize + gap);

                const box = this.add.rectangle(x, y, cellSize, cellSize, CELL_FILL)
                    .setOrigin(0, 0)
                    .setStrokeStyle(CELL_STROKE_WIDTH, CELL_STROKE);
                const label = this.add.text(x + cellSize / 2, y + cellSize / 2, '', {
                    fontFamily: CELL_FONT_FAMILY,
                    fontSize: labelSize,
                    color: CELL_LABEL_COLOR
                }).setOrigin(0.5);

                this.uiObjects.push(box, label);
                rowCells.push({ box, label });
            }
            this.boardCells.push(rowCells);
        }
    }

    private buildVirtualKeyboard(): void {
        if (!this.layout) {
            return;
        }

        this.clearKeyboardUi();
        this.keyBoxes.clear();

        const grid = this.layout.keyboardDock === 'right'
            ? [
                ['1', '2'],
                ['3', '4'],
                ['5', '6'],
                ['7', '8'],
                ['9', '0'],
                ['backspace', 'enter']
            ]
            : [
                ['1', '2', '3', '4'],
                ['5', '6', '7', '8'],
                ['9', '0', 'backspace', 'enter']
            ];

        for (let row = 0; row < this.layout.keyboardRows; row += 1) {
            for (let col = 0; col < this.layout.keyboardCols; col += 1) {
                const token = grid[row][col];
                const label = token === 'backspace' ? '⌫' : (token === 'enter' ? '⏎' : token);
                const x = this.layout.keyboardStartX + col * (this.layout.keyboardButtonWidth + this.layout.keyboardGap);
                const y = this.layout.keyboardStartY + row * (this.layout.keyboardButtonHeight + this.layout.keyboardGap);

                const { box } = createButton(
                    this,
                    x,
                    y,
                    this.layout.keyboardButtonWidth,
                    this.layout.keyboardButtonHeight,
                    label,
                    () => this.onVirtualKey(token),
                    this.keyboardObjects
                );

                if (/^\d$/.test(token)) {
                    this.keyBoxes.set(token, box);
                }
            }
        }

        this.paintKeys();
    }

    private handleToken(token: string): void {
        if (!this.round || this.phase !== 'playing' || this.revealGate.locked) {
            return;
        }

        if (token === 'backspace') {
            if (this.currentGuess.length > 0) {
                this.currentGuess = this.currentGuess.slice(0, -1);
                this.refreshBoardOnly();
            }
            return;
        }

        if (token === 'enter') {
            this.submitGuess();
            return;
        }

        if (!/^\d$/.test(token)) {
            return;
        }

        if (this.currentGuess.length >= this.round.n) {
            return;
        }

        if (this.currentGuess.length === 0 && token === '0') {
            return;
        }

        this.currentGuess += token;
        this.refreshBoardOnly();
    }

    private submitGuess(): void {
        if (!this.round) {
            return;
        }

        const statusBefore = this.round.status;
        const result = applyGuess(this.round, this.currentGuess);
        if (!result.accepted) {
            this.showToast(validationMessage(this.locale, result.reason, this.round.n));
            return;
        }

        this.hideToast();

        this.round = result.round;
        this.currentGuess = '';
        if (this.daily !== null) {
            getDailyStorage().saveGuesses(this.daily.dateKey, this.daily.digits, this.round.history.map((entry) => entry.guess));
        }

        if (shouldRecordRound(statusBefore, this.round.status)) {
            recordFinishedRound(
                getStatsStorage(), getBestStreakStore(), this.locale, this.selectedMode,
                this.round.n as DigitOption, this.round.status === 'won', this.round.attemptsUsed
            );
        }

        const finish = (): void => {
            this.revealRow = null;
            if (this.round && result.colors) {
                this.updateKeyStatus(this.round.history[this.round.history.length - 1].guess, result.colors);
            }

            if (this.round?.status === 'won') {
                this.phase = 'won';
                this.showEndUi(this.t('clear'));
            } else if (this.round?.status === 'lost') {
                this.phase = 'lost';
                this.showEndUi(this.t('gameOver'));
            }

            this.refreshUi();
        };

        const row = this.round.history.length - 1;
        if (result.colors && this.boardCells[row]) {
            this.startReveal(row, result.colors, finish);
        } else {
            finish();
        }
    }

    /** Flips the colours of row `row` in from the left; `onDone` runs when the last digit has flipped. */
    private startReveal(row: number, colors: DigitStatus[], onDone: () => void): void {
        const cells = this.boardCells[row];
        const plan = revealPlan(cells.length);
        this.revealRow = row;
        this.revealGate.begin(onDone);
        this.refreshBoardOnly();

        cells.forEach((cell, col) => {
            const top = cell.box.y;
            const size = cell.box.height;
            let painted = false;
            const isLast = col === cells.length - 1;
            const tween = this.tweens.addCounter({
                from: 0,
                to: 1,
                duration: FLIP_MS,
                delay: plan.delays[col],
                onUpdate: (tween) => {
                    const progress = tween.getValue() ?? 0;
                    if (progress >= 0.5 && !painted) {
                        painted = true;
                        cell.box.setFillStyle(COLORS[colors[col]]);
                    }
                    // Squash to a line at the middle of the flip, then grow back (about the cell's centre).
                    const scale = Math.abs(1 - 2 * progress);
                    cell.box.setScale(1, scale).setY(top + (size * (1 - scale)) / 2);
                    cell.label.setScale(1, scale);
                },
                onComplete: () => {
                    cell.box.setFillStyle(COLORS[colors[col]]).setScale(1, 1).setY(top);
                    cell.label.setScale(1, 1);
                    if (isLast) {
                        this.revealGate.finish();
                    }
                }
            });
            this.revealTweens.push(tween);
        });
    }

    /** Drops a running reveal: every digit takes its final colour at once and the input is unlocked. */
    private finishReveal(): void {
        if (!this.revealGate.locked) {
            return;
        }

        // Stop only the reveal tweens: other tweens of the Scene must keep running.
        this.revealTweens.forEach((tween) => tween.stop());
        this.revealTweens = [];
        this.revealGate.finish();
    }

    private showEndUi(statusMessage: string): void {
        this.clearEndUi();
        this.clearKeyboardUi();
        this.keyBoxes.clear();
        this.hideToast();
        // The result screen never shows the candidate line, whichever caller got here.
        this.candidateText?.setVisible(false);

        const width = this.layout?.width ?? this.scale.gameSize.width;
        const height = this.layout?.height ?? this.scale.gameSize.height;
        const centerX = this.layout?.boardCenterX ?? width / 2;

        createText(this, centerX, 52, statusMessage, 22, '#f8fafc', 0.5, this.endUiObjects);
        if (this.phase === 'lost' && this.round) {
            createText(this, centerX, 82, this.formatAnswerReveal(this.round.answer), 18, '#fca5a5', 0.5, this.endUiObjects);
        }

        this.endClickOverlay = this.add.rectangle(0, 0, width, height, 0x000000, 0.001)
            .setOrigin(0, 0)
            .setInteractive({ useHandCursor: true })
            .on('pointerdown', () => {
                this.beginNextRoundFromTrigger();
            });

        const buttonWidth = 240;
        const buttonHeight = 44;
        const buttonX = (width - buttonWidth) / 2;
        const buttonY = height - 70;

        createButton(
            this,
            buttonX,
            buttonY,
            buttonWidth,
            buttonHeight,
            this.t('reselectDigits'),
            () => this.goToTitle(),
            this.endUiObjects
        );

        if (this.layout && this.round) {
            this.buildStatsUi(this.layout, this.round.n as DigitOption);
        }
    }

    /** The stats of the finished round's mode and digit count, and the "clear stats" button (spec: stats.md). */
    private buildStatsUi(layout: LayoutMetrics, digits: DigitOption): void {
        const entry = getEntry(getStatsStorage().load(), this.selectedMode, digits);
        const empty = entry.played === 0;
        const lines = statsLines(this.locale, entry);
        const color = '#cbd5e1';
        const store = this.endUiObjects;
        const probe = createText(this, 0, 0, empty ? this.t('statsEmpty') : lines.one, STATS_FONT_PX, color, 0.5, store);
        const placement = computeStatsLayout({ layout, oneLineWidth: probe.width, empty });
        const [first, ...rest] = placement.lineCenters;
        const parts = statsParts(this.locale, entry);
        const texts = {
            empty: [this.t('statsEmpty')],
            one: [lines.one],
            two: [lines.first, lines.second],
            rows: [parts.rate, parts.record, parts.streak, parts.average]
        }[placement.kind];

        probe.setText(texts[0]).setPosition(placement.centerX, first);
        rest.forEach((y, index) => {
            createText(this, placement.centerX, y, texts[index + 1], STATS_FONT_PX, color, 0.5, store);
        });

        const { button } = placement;
        const clear = createButton(
            this, button.x, button.y, button.width, button.height, this.t('statsClear'),
            () => this.onClearPress(clear.text, button.width), store, STATS_CLEAR_FONT_PX
        );

        const copyRect = placement.copyButton;
        const copy = createButton(
            this, copyRect.x, copyRect.y, copyRect.width, copyRect.height, this.t('copy'),
            () => this.onCopyPress(copy.text, copyRect.width), store, STATS_CLEAR_FONT_PX
        );
    }

    /** Copies the finished round (spec: docs/spec.md, 「コピー」). A refused write shows a short note on the button. */
    private async onCopyPress(label: GameObjects.Text, buttonWidth: number): Promise<void> {
        if (!this.round) {
            return;
        }
        const copied = await copyToClipboard(shareText(this.round));
        if (copied || !label.active) {
            return;
        }

        label.setText(this.t('copyFailed'))
            .setFontSize(STATS_PENDING_FONT_PX)
            .setAlign('center')
            .setWordWrapWidth(buttonWidth - STATS_PENDING_PADDING, true);
        this.time.delayedCall(COPY_FAILED_MS, () => {
            if (label.active) {
                label.setText(this.t('copy')).setFontSize(STATS_CLEAR_FONT_PX).setWordWrapWidth(null);
            }
        });
    }

    /** First press: asks for a second one (the label says so for a while). Second press in time: erases all stats. */
    private onClearPress(label: GameObjects.Text, buttonWidth: number): void {
        const press = pressClear(this.clearArmedAt, this.time.now);

        this.cancelClearTimer();
        this.clearArmedAt = press.armedAt;

        if (press.action === 'erase') {
            getStatsStorage().clear();
            this.showEndUiForPhase();
            return;
        }

        label.setText(this.t('statsClearConfirm'))
            .setFontSize(STATS_PENDING_FONT_PX)
            .setAlign('center')
            .setWordWrapWidth(buttonWidth - STATS_PENDING_PADDING, true);
        this.clearTimer = this.time.delayedCall(STATS_CLEAR_CONFIRM_MS, () => {
            this.clearTimer = null;
            this.clearArmedAt = null;
            label.setText(this.t('statsClear')).setFontSize(STATS_CLEAR_FONT_PX).setWordWrapWidth(null);
        });
    }

    private cancelClearTimer(): void {
        this.clearTimer?.destroy();
        this.clearTimer = null;
    }

    private formatAnswerReveal(answer: string): string {
        if (this.locale === 'ja') {
            return `正解: ${answer}`;
        }
        return `Answer: ${answer}`;
    }

    private t(key: TextKey): string {
        return translate(this.locale, key);
    }

    private updateKeyStatus(guess: string, colors: DigitStatus[]): void {
        for (let i = 0; i < guess.length; i += 1) {
            const digit = guess[i];
            const next = colors[i];
            const current = this.keyStatus.get(digit);
            if (!current || KEY_PRIORITY[next] > KEY_PRIORITY[current]) {
                this.keyStatus.set(digit, next);
            }
        }

        this.paintKeys();
    }

    /** Colours the on-screen keys with what the guesses so far have shown. */
    private paintKeys(): void {
        for (const [digit, status] of this.keyStatus.entries()) {
            const box = this.keyBoxes.get(digit);
            if (box) {
                box.setFillStyle(COLORS[status]);
            }
        }
    }

    private refreshUi(): void {
        if (!this.round) {
            return;
        }

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the round (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Game',
                phase: this.phase,
                digits: this.round.n,
                mode: this.round.mode,
                daily: this.daily !== null,
                attemptsUsed: this.round.attemptsUsed,
                attemptLimit: this.round.attemptLimit
            };
        }

        this.refreshBoardOnly();
        this.refreshCandidateLine();
    }

    private refreshBoardOnly(): void {
        if (!this.round) {
            return;
        }

        for (let row = 0; row < this.boardCells.length; row += 1) {
            const history = this.round.history[row];

            for (let col = 0; col < this.boardCells[row].length; col += 1) {
                const cell = this.boardCells[row][col];

                if (history) {
                    const digit = history.guess[col] ?? '';
                    const color = history.colors[col] ?? 'gray';
                    cell.label.setText(digit);
                    cell.box.setFillStyle(row === this.revealRow ? CELL_FILL : COLORS[color]);
                    continue;
                }

                if (row === this.round.attemptsUsed) {
                    const digit = this.currentGuess[col] ?? '';
                    cell.label.setText(digit);
                } else {
                    cell.label.setText('');
                }

                cell.box.setFillStyle(CELL_FILL);
            }
        }
    }

    private cleanupMainUi(): void {
        for (const obj of this.uiObjects) {
            obj.destroy();
        }
        this.uiObjects = [];
        this.clearKeyboardUi();
        this.boardCells = [];
        this.keyBoxes.clear();
        this.toastText = null;
        this.toastBg = null;
        this.candidateText = null;
        this.hideToast();
        this.layout = null;
    }

    private clearKeyboardUi(): void {
        for (const obj of this.keyboardObjects) {
            obj.destroy();
        }
        this.keyboardObjects = [];
    }

    private clearEndUi(): void {
        this.cancelClearTimer();
        this.clearArmedAt = null;

        if (this.endClickOverlay) {
            this.endClickOverlay.destroy();
            this.endClickOverlay = null;
        }

        for (const obj of this.endUiObjects) {
            obj.destroy();
        }
        this.endUiObjects = [];
    }
}
