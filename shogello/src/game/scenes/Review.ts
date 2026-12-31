// Post-game review Scene (docs/spec/review.md): replay a finished game and try other moves as a branch.
import { type GameObjects, type Input as PhaserInput, Scale, Scene } from 'phaser';
import { SceneExit } from 'scene';
import {
    advanceBlunderAnalysis,
    analysisDone,
    type BlunderAnalysis,
    type BlunderMark,
    createBlunderAnalysis,
    visibleBlunder,
} from '../logic/blunder';
import type { Cell } from '../logic/board';
import { IDLE, type Input, type Interaction, step, stoneEnabled, type View } from '../logic/interaction';
import {
    BOARD_PX,
    cellAt,
    cellOrigin,
    type Rect,
    rectCenter,
    rectContains,
    type ReviewLayout,
    reviewLayout,
} from '../logic/layout';
import { reviewLines, stoneButtonLabel, winnerText } from '../logic/messages';
import type { GameMode } from '../logic/mode';
import { hasPromoteChoice } from '../logic/moveHint';
import { dropsOf, type Move, movesOf } from '../logic/moves';
import {
    canStepBack,
    canStepForward,
    createReview,
    isBranching,
    lastMoveOf,
    playInReview,
    type Review as ReviewState,
    returnToMain,
    stepBack,
    stepForward,
} from '../logic/review';
import { type GameState, newGame } from '../logic/rules';
import { BOARD_SIZE, CELL, FONT_BUTTON, FONT_MAIN, FONT_PIECE, FONT_SUB, STONE_STOCK } from '../params';
import { paintPiece } from './pieceView';
import { addLabel, applyScreenSize, COLOR, RotateGuard, screenSizeChanged, UI_FONT } from './ui';

export interface ReviewData {
    /** The finished game Result showed; handed back to Result unchanged. */
    finalState: GameState;
    /** The game's record (Result's own `Move[]`; the review only reads it). */
    record: Move[];
    /** Against the CPU, or two players on this device. */
    mode: GameMode;
    /** Present when the Scene is rebuilt at a new logical size mid-review. */
    resume?: ReviewSnapshot;
}

interface ReviewSnapshot {
    review: ReviewState;
    ix: Interaction;
    analysis: BlunderAnalysis;
}

const DEPTH = { board: 0, kanji: 1, frames: 2, top: 4, blunder: 4.25, blunderBadge: 4.3, hud: 5 } as const;

export class Review extends Scene {
    private data0!: ReviewData;
    private review!: ReviewState;
    private ix: Interaction = IDLE;
    private analysis!: BlunderAnalysis;
    private layout!: ReviewLayout;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private board!: GameObjects.Graphics;
    private frames!: GameObjects.Graphics;
    private top!: GameObjects.Graphics;
    private blunderLayer!: GameObjects.Graphics;
    private blunderBadge!: GameObjects.Text;
    private blunderLabel!: GameObjects.Text;
    private actions!: GameObjects.Graphics;
    private kanji: GameObjects.Text[][] = [];
    private progressLabel!: GameObjects.Text;
    private statusLabel!: GameObjects.Text;
    private stoneLabel!: GameObjects.Text;
    private promoteLabel!: GameObjects.Text;
    private keepLabel!: GameObjects.Text;
    private endLabel!: GameObjects.Text;
    private backLabel!: GameObjects.Text;
    private forwardLabel!: GameObjects.Text;
    private mainLabel!: GameObjects.Text;
    private exitLabel!: GameObjects.Text;

    constructor() {
        super('Review');
    }

    init(data: ReviewData) {
        this.data0 = data;
        this.review =
            data.resume?.review ??
            createReview(
                data.record,
                newGame(STONE_STOCK, data.finalState.moveLimit),
                data.finalState.outcome?.reason === 'resign' ? data.finalState.outcome : null,
            );
        this.ix = data.resume?.ix ?? IDLE;
        this.analysis =
            data.resume?.analysis ?? createBlunderAnalysis(this.review.record, this.review.initial);
    }

    create() {
        const { width, height } = applyScreenSize(this);
        this.layout = reviewLayout(height);
        this.createObjects(width);
        this.guard = new RotateGuard(this, () => this.render());
        this.exit = new SceneExit(this);
        this.input.on('pointerdown', this.onPointer, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointer, this));
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));
        this.render();

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Review' },
                mode: { get: () => this.data0.mode },
                plies: { get: () => this.review.state.plies },
                cursor: { get: () => this.review.cursor },
                branch: { get: () => this.review.branch.length },
                total: { get: () => this.review.record.length },
                turn: { get: () => this.review.state.turn },
                stock: { get: () => this.review.state.stock },
                outcome: { get: () => this.review.state.outcome },
                phase: { get: () => this.ix.phase },
                guard: { get: () => this.guard.active },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                buttons: {
                    get: () => ({
                        stone: rectCenter(this.layout.stone),
                        promote: rectCenter(this.layout.promote),
                        keep: rectCenter(this.layout.keep),
                        back: rectCenter(this.layout.back),
                        forward: rectCenter(this.layout.forward),
                        main: rectCenter(this.layout.main),
                        exit: rectCenter(this.layout.exit),
                    }),
                },
                blunder: { get: () => visibleBlunder(this.analysis, this.review) },
                blunders: {
                    get: () =>
                        this.analysis.judgments
                            .filter((j) => j.blunder && j.recommended !== null)
                            .map((j) => ({ index: j.index, actual: j.move, recommended: j.recommended })),
                },
                analyzed: { get: () => this.analysis.judgments.length },
                analysisDone: { get: () => analysisDone(this.analysis) },
                cellCenter: {
                    value: (x: number, y: number) => {
                        const o = cellOrigin(this.layout, { x, y });
                        return { x: o.x + CELL / 2, y: o.y + CELL / 2 };
                    },
                },
                moves: {
                    // Read-only: the legal moves of the piece at (x, y) in the position shown.
                    value: (x: number, y: number) =>
                        movesOf(this.review.state.board, x, y).map((m) => ({ x: m.to.x, y: m.to.y, promote: m.promote })),
                },
                drops: {
                    value: () =>
                        dropsOf(this.review.state.board, this.review.state.turn).map((m) => ({ x: m.to.x, y: m.to.y })),
                },
                piece: {
                    value: (x: number, y: number) => {
                        const p = this.review.state.board[y][x];
                        return p ? { kind: p.kind, promoted: p.promoted, owner: p.owner } : null;
                    },
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    // --- objects -------------------------------------------------------------------------------------------

    private createObjects(width: number) {
        const l = this.layout;
        const cx = width / 2;
        this.board = this.add.graphics().setDepth(DEPTH.board);
        this.frames = this.add.graphics().setDepth(DEPTH.frames);
        this.top = this.add.graphics().setDepth(DEPTH.top);
        this.blunderLayer = this.add.graphics().setDepth(DEPTH.blunder);
        this.blunderBadge = addLabel(this, 0, 0, '', FONT_SUB).setDepth(DEPTH.blunderBadge).setVisible(false);
        this.actions = this.add.graphics().setDepth(DEPTH.hud);
        this.kanji = [];
        for (let y = 0; y < BOARD_SIZE; y++) {
            const row: GameObjects.Text[] = [];
            for (let x = 0; x < BOARD_SIZE; x++) {
                const o = cellOrigin(l, { x, y });
                row.push(
                    this.add
                        .text(o.x + CELL / 2, o.y + CELL / 2, '', { fontFamily: UI_FONT, fontSize: `${FONT_PIECE}px` })
                        .setOrigin(0.5)
                        .setDepth(DEPTH.kanji)
                        .setVisible(false),
                );
            }
            this.kanji.push(row);
        }
        this.progressLabel = addLabel(this, cx, l.hudY[0], '', FONT_MAIN).setDepth(DEPTH.hud);
        this.statusLabel = addLabel(this, cx, l.hudY[1], '', FONT_MAIN).setDepth(DEPTH.hud);
        this.blunderLabel = addLabel(this, l.boardX + BOARD_PX, l.hudY[0], '悪手', FONT_MAIN, COLOR.blunderText)
            .setOrigin(1, 0.5)
            .setDepth(DEPTH.hud)
            .setVisible(false);
        const labelAt = (r: Rect, text: string): GameObjects.Text => {
            const c = rectCenter(r);
            return addLabel(this, c.x, c.y, text, FONT_BUTTON).setDepth(DEPTH.hud);
        };
        this.stoneLabel = labelAt(l.stone, '');
        this.promoteLabel = labelAt(l.promote, '成る');
        this.keepLabel = labelAt(l.keep, '成らない');
        this.endLabel = labelAt(l.stone, '').setColor(COLOR.accent);
        this.backLabel = labelAt(l.back, '戻る');
        this.forwardLabel = labelAt(l.forward, '進む');
        this.mainLabel = labelAt(l.main, '本譜に戻る');
        this.exitLabel = labelAt(l.exit, '結果へ戻る');
    }

    // --- input ---------------------------------------------------------------------------------------------

    private view(): View {
        const state = this.review.state;
        return { board: state.board, stock: state.stock[state.turn], owner: state.turn };
    }

    private onPointer(p: PhaserInput.Pointer) {
        if (!p.wasTouch && !p.leftButtonDown()) return; // only the left mouse button or a touch plays
        if (this.guard.active) return;
        const l = this.layout;
        if (rectContains(l.back, p.x, p.y)) {
            this.goBack();
            return;
        }
        if (rectContains(l.forward, p.x, p.y)) {
            this.goForward();
            return;
        }
        if (rectContains(l.main, p.x, p.y)) {
            this.backToMain();
            return;
        }
        if (rectContains(l.exit, p.x, p.y)) {
            this.toResult();
            return;
        }
        if (this.review.state.outcome) return;
        if (this.ix.phase === 'promote') {
            if (rectContains(l.promote, p.x, p.y)) this.apply({ kind: 'choose', promote: true });
            else if (rectContains(l.keep, p.x, p.y)) this.apply({ kind: 'choose', promote: false });
            else this.apply({ kind: 'away' });
            return;
        }
        if (rectContains(l.stone, p.x, p.y)) {
            this.apply({ kind: 'stone' });
            return;
        }
        const cell = cellAt(l, p.x, p.y);
        this.apply(cell ? { kind: 'cell', cell } : { kind: 'away' });
    }

    private apply(input: Input) {
        const { next, commit } = step(this.ix, input, this.view());
        this.ix = next;
        if (commit) {
            this.review = playInReview(this.review, commit);
            this.ix = IDLE;
        }
        this.render();
    }

    private goBack() {
        if (!canStepBack(this.review)) return;
        this.review = stepBack(this.review);
        this.ix = IDLE;
        this.render();
    }

    private goForward() {
        if (!canStepForward(this.review)) return;
        this.review = stepForward(this.review);
        this.ix = IDLE;
        this.render();
    }

    private backToMain() {
        if (!isBranching(this.review)) return;
        this.review = returnToMain(this.review);
        this.ix = IDLE;
        this.render();
    }

    private toResult() {
        this.exit.to('Result', { state: this.data0.finalState, record: this.data0.record, mode: this.data0.mode });
    }

    private onResize() {
        // Rebuild at the new logical size, keeping the position, the branch, the selection and the analysis.
        if (screenSizeChanged(this)) {
            this.exit.to('Review', {
                finalState: this.data0.finalState,
                record: this.data0.record,
                mode: this.data0.mode,
                resume: { review: this.review, ix: this.ix, analysis: this.analysis },
            });
        }
    }

    /** One analysis step per frame keeps the controls responsive while a long record is judged. */
    update() {
        if (analysisDone(this.analysis)) return;
        const count = this.analysis.judgments.length;
        this.analysis = advanceBlunderAnalysis(this.analysis);
        const judged = this.analysis.judgments[count];
        if (judged?.blunder && judged.index === this.review.cursor && this.review.branch.length === 0) {
            this.render();
        }
    }

    // --- drawing -------------------------------------------------------------------------------------------

    private render() {
        const mark = visibleBlunder(this.analysis, this.review);
        this.drawBoard(mark);
        this.drawFrames();
        this.drawBlunder(mark);
        this.drawInfo(mark);
        this.drawActions();
    }

    private drawBoard(mark: BlunderMark | null) {
        const g = this.board;
        g.clear();
        const state = this.review.state;
        const ended = state.outcome !== null;
        const ix = this.ix;
        const highlights = new Set<number>();
        if (!ended) {
            for (const m of ix.targets) highlights.add(m.to.y * BOARD_SIZE + m.to.x);
            if (ix.phase === 'promote') highlights.add(ix.pending[0].to.y * BOARD_SIZE + ix.pending[0].to.x);
        }
        const actual = mark?.actual ?? null;
        for (let y = 0; y < BOARD_SIZE; y++) {
            for (let x = 0; x < BOARD_SIZE; x++) {
                const o = cellOrigin(this.layout, { x, y });
                const isFrom = !ended && ix.from !== null && ix.from.x === x && ix.from.y === y;
                const isBlunder =
                    actual !== null &&
                    ((actual.from !== null && actual.from.x === x && actual.from.y === y) ||
                        (actual.to.x === x && actual.to.y === y));
                const color = isFrom
                    ? COLOR.selected
                    : highlights.has(y * BOARD_SIZE + x)
                      ? COLOR.target
                      : isBlunder
                        ? COLOR.blunderCell
                        : COLOR.board;
                g.fillStyle(color, 1);
                g.fillRect(o.x, o.y, CELL - 1, CELL - 1);
                const piece = state.board[y][x];
                if (piece) paintPiece(g, this.kanji[y][x], piece, o.x + CELL / 2, o.y + CELL / 2);
                else this.kanji[y][x].setVisible(false);
            }
        }
    }

    private frameCell(g: GameObjects.Graphics, c: Cell, color: number, width: number) {
        const o = cellOrigin(this.layout, c);
        g.lineStyle(width, color, 1);
        g.strokeRect(o.x + 1, o.y + 1, CELL - 3, CELL - 3);
    }

    private drawFrames() {
        this.frames.clear();
        this.top.clear();
        const last = lastMoveOf(this.review);
        if (last) {
            if (last.from) this.frameCell(this.frames, last.from, COLOR.lastMove, 3);
            this.frameCell(this.frames, last.to, COLOR.lastMove, 3);
        }
        const king = this.review.state.outcome?.kingCell;
        if (king) this.frameCell(this.top, king, COLOR.kingFrame, 4);
    }

    /** The blunder mark: the actual move's red × and the recommended move in the hint's purple style. */
    private drawBlunder(mark: BlunderMark | null) {
        const g = this.blunderLayer;
        g.clear();
        this.blunderBadge.setVisible(false);
        if (!mark) return;
        const actualTo = cellOrigin(this.layout, mark.actual.to);
        const cx = actualTo.x + CELL - 13;
        const cy = actualTo.y + CELL - 13;
        const r = 6;
        g.lineStyle(6, 0xffffff, 1);
        g.lineBetween(cx - r, cy - r, cx + r, cy + r);
        g.lineBetween(cx - r, cy + r, cx + r, cy - r);
        g.lineStyle(3, COLOR.blunderMark, 1);
        g.lineBetween(cx - r, cy - r, cx + r, cy + r);
        g.lineBetween(cx - r, cy + r, cx + r, cy - r);
        if (mark.recommended.from) this.blunderFrame(mark.recommended.from);
        this.blunderFrame(mark.recommended.to);
        if (!hasPromoteChoice(this.review.state, mark.recommended)) return;
        const o = cellOrigin(this.layout, mark.recommended.to);
        const w = mark.recommended.promote ? 24 : 42;
        const h = 24;
        g.fillStyle(COLOR.hintButton, 1);
        g.fillRoundedRect(o.x + 4, o.y + 4, w, h, 5);
        g.lineStyle(2, COLOR.hintFrame, 1);
        g.strokeRoundedRect(o.x + 4, o.y + 4, w, h, 5);
        this.blunderBadge
            .setText(mark.recommended.promote ? '成' : '不成')
            .setPosition(o.x + 4 + w / 2, o.y + 4 + h / 2)
            .setVisible(true);
    }

    private blunderFrame(c: Cell) {
        const o = cellOrigin(this.layout, c);
        this.blunderLayer.lineStyle(4, COLOR.hintMark, 1);
        this.blunderLayer.strokeRect(o.x + 2, o.y + 2, CELL - 5, CELL - 5);
    }

    private drawInfo(mark: BlunderMark | null) {
        const lines = reviewLines(this.review, this.data0.mode);
        this.progressLabel
            .setText(lines.progress)
            .setColor(lines.progressHighlight ? COLOR.accent : COLOR.text);
        this.statusLabel.setText(lines.status).setColor(lines.statusHighlight ? COLOR.accent : COLOR.sub);
        this.blunderLabel.setVisible(mark !== null);
    }

    private drawActions() {
        const g = this.actions;
        g.clear();
        const state = this.review.state;
        const ended = state.outcome !== null;
        const promoting = !ended && this.ix.phase === 'promote';
        this.stoneLabel.setVisible(false);
        this.promoteLabel.setVisible(false);
        this.keepLabel.setVisible(false);
        this.endLabel.setVisible(false);

        if (ended) {
            this.endLabel.setText(winnerText(state.outcome!, this.data0.mode)).setVisible(true);
        } else if (promoting) {
            this.promoteLabel.setVisible(true).setColor(COLOR.text);
            this.keepLabel.setVisible(true).setColor(COLOR.text);
            this.drawButton(g, this.layout.promote, COLOR.button, true);
            this.drawButton(g, this.layout.keep, COLOR.button, true);
        } else {
            const enabled = stoneEnabled(this.view());
            this.drawButton(g, this.layout.stone, enabled ? COLOR.button : COLOR.buttonDim, enabled);
            this.stoneLabel
                .setText(stoneButtonLabel(state.stock[state.turn], this.ix.phase === 'stone'))
                .setColor(enabled ? COLOR.text : COLOR.dim)
                .setVisible(true);
        }

        const back = canStepBack(this.review);
        const forward = canStepForward(this.review);
        const main = isBranching(this.review);
        this.drawNav(g, this.layout.back, this.backLabel, back);
        this.drawNav(g, this.layout.forward, this.forwardLabel, forward);
        this.drawNav(g, this.layout.main, this.mainLabel, main);
        this.drawNav(g, this.layout.exit, this.exitLabel, true);
    }

    private drawButton(g: GameObjects.Graphics, r: Rect, fill: number, enabled: boolean) {
        g.fillStyle(fill, 1);
        g.fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(3, enabled ? 0xffffff : COLOR.disabled, 1);
        g.strokeRect(r.x, r.y, r.w, r.h);
    }

    private drawNav(g: GameObjects.Graphics, r: Rect, label: GameObjects.Text, enabled: boolean) {
        this.drawButton(g, r, enabled ? COLOR.button : COLOR.buttonDim, enabled);
        label.setColor(enabled ? COLOR.text : COLOR.dim);
    }
}
