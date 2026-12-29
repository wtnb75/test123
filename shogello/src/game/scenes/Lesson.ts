// One practice lesson (docs/spec/lessons.md): play a single move and see whether it is the right answer.
import { type GameObjects, type Input as PhaserInput, Scale, Scene } from 'phaser';
import { SceneExit } from 'scene';
import type { Cell } from '../logic/board';
import { IDLE, type Input, type Interaction, step, stoneEnabled } from '../logic/interaction';
import { cellAt, cellOrigin, type LessonLayout, lessonLayout, type Rect, rectCenter, rectContains } from '../logic/layout';
import {
    answerLesson,
    findLesson,
    isCorrectMove,
    type Lesson as LessonPuzzle,
    lessonFeedbackText,
    lessonHasStone,
    type LessonId,
    type LessonSession,
    startLesson,
} from '../logic/lessons';
import { stoneButtonLabel } from '../logic/messages';
import { allMoves, type Move } from '../logic/moves';
import { BOARD_SIZE, CELL, FONT_BUTTON, FONT_MAIN, FONT_PIECE } from '../params';
import { paintPiece } from './pieceView';
import { addLabel, applyScreenSize, COLOR, RotateGuard, screenSizeChanged, UI_FONT } from './ui';

interface LastMove {
    from: Cell | null;
    to: Cell;
}

/** What a rebuild of the Scene (a new logical size mid-lesson) carries over. */
interface LessonSnapshot {
    session: LessonSession;
    ix: Interaction;
    last: LastMove | null;
}

export interface LessonData {
    id: LessonId;
    /** Present when the Scene is rebuilt at a new logical size. */
    resume?: LessonSnapshot;
}

const DEPTH = { board: 0, kanji: 1, frames: 2, hud: 5 } as const;

export class Lesson extends Scene {
    private lesson!: LessonPuzzle;
    private session!: LessonSession;
    private ix: Interaction = IDLE;
    private last: LastMove | null = null;
    private layout!: LessonLayout;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private board!: GameObjects.Graphics;
    private frames!: GameObjects.Graphics;
    private actions!: GameObjects.Graphics;
    private kanji: GameObjects.Text[][] = [];
    private header: GameObjects.Text[] = [];
    private stoneLabel!: GameObjects.Text;
    private titleLabel!: GameObjects.Text;
    private promoteLabel!: GameObjects.Text;
    private keepLabel!: GameObjects.Text;

    constructor() {
        super('Lesson');
    }

    init(data: LessonData) {
        this.lesson = findLesson(data.id);
        this.session = data.resume?.session ?? startLesson(data.id);
        this.ix = data.resume?.ix ?? IDLE;
        this.last = data.resume?.last ?? null;
    }

    create() {
        const { height } = applyScreenSize(this);
        this.layout = lessonLayout(height);
        this.createObjects();
        this.guard = new RotateGuard(this, () => this.render());
        this.exit = new SceneExit(this);
        this.input.on('pointerdown', this.onPointer, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointer, this));
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));
        this.render();

        if (import.meta.env.DEV) {
            const qa = {};
            const mapMove = (m: Move) => ({
                from: m.from ? { x: m.from.x, y: m.from.y } : null,
                to: { x: m.to.x, y: m.to.y },
                promote: m.promote,
            });
            Object.defineProperties(qa, {
                scene: { get: () => 'Lesson' },
                id: { get: () => this.lesson.id },
                status: { get: () => this.session.status },
                feedback: { get: () => this.session.feedback },
                phase: { get: () => this.ix.phase },
                guard: { get: () => this.guard.active },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                cellCenter: {
                    value: (x: number, y: number) => {
                        const o = cellOrigin(this.layout, { x, y });
                        return { x: o.x + CELL / 2, y: o.y + CELL / 2 };
                    },
                },
                buttons: {
                    get: () => ({
                        title: rectCenter(this.titleRect()),
                        stone: rectCenter(this.layout.stone),
                        promote: rectCenter(this.layout.promote),
                        keep: rectCenter(this.layout.keep),
                    }),
                },
                legalMoves: { get: () => this.legalMoves().map(mapMove) },
                correctMoves: {
                    get: () => this.legalMoves().filter((m) => isCorrectMove(this.lesson, m)).map(mapMove),
                },
                piece: {
                    value: (x: number, y: number) => {
                        const p = this.session.state.board[y][x];
                        return p ? { kind: p.kind, promoted: p.promoted, owner: p.owner } : null;
                    },
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    // --- objects -------------------------------------------------------------------------------------------

    private createObjects() {
        const l = this.layout;
        this.board = this.add.graphics().setDepth(DEPTH.board);
        this.frames = this.add.graphics().setDepth(DEPTH.frames);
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
        const cx = l.boardX + (CELL * BOARD_SIZE) / 2;
        this.header = l.headerY.map((y, i) =>
            addLabel(this, cx, y, '', FONT_MAIN, i === 0 ? COLOR.accent : COLOR.text).setDepth(DEPTH.hud),
        );
        const stone = rectCenter(l.stone);
        this.stoneLabel = addLabel(this, stone.x, stone.y, '', FONT_BUTTON).setDepth(DEPTH.hud);
        const title = rectCenter(this.titleRect());
        this.titleLabel = addLabel(this, title.x, title.y, 'タイトルへ', FONT_BUTTON).setDepth(DEPTH.hud);
        const yes = rectCenter(l.promote);
        const no = rectCenter(l.keep);
        this.promoteLabel = addLabel(this, yes.x, yes.y, '成る', FONT_BUTTON).setDepth(DEPTH.hud);
        this.keepLabel = addLabel(this, no.x, no.y, '成らない', FONT_BUTTON).setDepth(DEPTH.hud);
    }

    // --- input ---------------------------------------------------------------------------------------------

    private view() {
        return { board: this.session.state.board, stock: this.session.state.stock[0] };
    }

    private legalMoves(): Move[] {
        return allMoves(this.session.state.board, 0, this.session.state.stock[0]);
    }

    /** The whole action row when there is no stone button, otherwise the right-hand part. */
    private titleRect(): Rect {
        return lessonHasStone(this.lesson) ? this.layout.title : this.layout.action;
    }

    private onPointer(p: PhaserInput.Pointer) {
        if (!p.wasTouch && !p.leftButtonDown()) return; // only the left mouse button or a touch plays
        if (this.guard.active || this.exit.leaving) return;
        const l = this.layout;
        if (this.session.status === 'asking' && this.ix.phase === 'promote') {
            if (rectContains(l.promote, p.x, p.y)) this.apply({ kind: 'choose', promote: true });
            else if (rectContains(l.keep, p.x, p.y)) this.apply({ kind: 'choose', promote: false });
            else this.apply({ kind: 'away' });
            return;
        }
        if (rectContains(this.titleRect(), p.x, p.y)) {
            this.exit.to('Title');
            return;
        }
        if (this.session.status !== 'asking') return;
        if (lessonHasStone(this.lesson) && rectContains(l.stone, p.x, p.y)) {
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
            this.session = answerLesson(this.session, commit);
            this.last = this.session.status === 'correct' ? { from: commit.from, to: commit.to } : null;
        }
        this.render();
    }

    private onResize() {
        // Rebuild at the new logical size, keeping the lesson and what is shown.
        if (screenSizeChanged(this)) {
            const { session, ix, last } = this;
            this.exit.to('Lesson', { id: this.lesson.id, resume: { session, ix, last } });
        }
    }

    // --- drawing -------------------------------------------------------------------------------------------

    private render() {
        this.drawBoard();
        this.drawFrames();
        this.drawHeader();
        this.drawActions();
    }

    private drawBoard() {
        const g = this.board;
        g.clear();
        const ix = this.ix;
        const highlights = new Set<number>();
        for (const m of ix.targets) highlights.add(m.to.y * BOARD_SIZE + m.to.x);
        if (ix.phase === 'promote') highlights.add(ix.pending[0].to.y * BOARD_SIZE + ix.pending[0].to.x);
        for (let y = 0; y < BOARD_SIZE; y++) {
            for (let x = 0; x < BOARD_SIZE; x++) {
                const o = cellOrigin(this.layout, { x, y });
                const isFrom = ix.from !== null && ix.from.x === x && ix.from.y === y;
                const color = isFrom ? COLOR.selected : highlights.has(y * BOARD_SIZE + x) ? COLOR.target : COLOR.board;
                g.fillStyle(color, 1);
                g.fillRect(o.x, o.y, CELL - 1, CELL - 1);
                const piece = this.session.state.board[y][x];
                if (piece) paintPiece(g, this.kanji[y][x], piece, o.x + CELL / 2, o.y + CELL / 2);
                else this.kanji[y][x].setVisible(false);
            }
        }
    }

    private drawFrames() {
        this.frames.clear();
        if (!this.last) return;
        if (this.last.from) this.frameCell(this.last.from);
        this.frameCell(this.last.to);
    }

    private frameCell(c: Cell) {
        const o = cellOrigin(this.layout, c);
        this.frames.lineStyle(3, COLOR.lastMove, 1);
        this.frames.strokeRect(o.x + 1, o.y + 1, CELL - 3, CELL - 3);
    }

    private drawHeader() {
        this.header[0].setText(this.lesson.title);
        this.header[1].setText(this.lesson.prompt);
        const feedback = this.session.feedback;
        this.header[2]
            .setText(lessonFeedbackText(feedback))
            .setColor(feedback === 'right' ? COLOR.feedbackRight : feedback === 'wrong' ? COLOR.feedbackWrong : COLOR.text);
    }

    private drawActions() {
        const g = this.actions;
        g.clear();
        const l = this.layout;
        const hasStone = lessonHasStone(this.lesson);
        const asking = this.session.status === 'asking';
        const promoting = asking && this.ix.phase === 'promote';
        this.stoneLabel.setVisible(hasStone && !promoting);
        this.titleLabel.setVisible(!promoting);
        this.promoteLabel.setVisible(promoting);
        this.keepLabel.setVisible(promoting);
        if (promoting) {
            this.drawButton(l.promote, COLOR.button);
            this.drawButton(l.keep, COLOR.button);
            return;
        }
        if (hasStone) {
            const enabled = asking && !this.guard.active && stoneEnabled(this.view());
            this.drawButton(l.stone, enabled ? COLOR.button : COLOR.buttonDim);
            this.stoneLabel
                .setText(stoneButtonLabel(this.session.state.stock[0], this.ix.phase === 'stone'))
                .setColor(enabled ? COLOR.text : COLOR.dim);
        }
        this.drawButton(this.titleRect(), COLOR.button);
    }

    private drawButton(r: Rect, fill: number) {
        const g = this.actions;
        g.fillStyle(fill, 1);
        g.fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(3, 0xffffff, 1);
        g.strokeRect(r.x, r.y, r.w, r.h);
    }
}
