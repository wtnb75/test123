import { Scale, Scene, type Cameras, type GameObjects, type Input } from 'phaser';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import {
    BUTTON_W,
    FONT_RESULT,
    FONT_RESULT_TITLE,
    RESULT_BUTTON_FROM_BOTTOM,
    RESULT_LIST_BOTTOM_MARGIN,
    RESULT_ROW_H,
    SCREEN_WIDTH,
    WORDBOOK_LIST_TOP,
} from '../params';
import { clampScroll, isDragLive, wheelStep } from '../logic/results';
import { formatWordbookCount, wordbookRows } from '../logic/wordbook';
import { WORDS } from '../logic/words';
import {
    addButton,
    addLabel,
    applyScreenSize,
    BG_COLOR,
    type ButtonHandle,
    COLOR,
    MONO_FONT,
    RotateGuard,
    screenSizeChanged,
    wordbook,
} from './ui';

/** The list is drawn far below the screen so only its own camera (a window onto it) shows it. */
const LIST_WORLD_Y = 10000;
const LIST_LEFT = 16;
const TITLE_Y = 24;
const COUNT_Y = 56;

/** docs/spec/wordbook.md "Wordbook": the words completed so far, newest first. Read-only. */
export class Wordbook extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private scroll = 0;
    private contentHeight = 0;
    private viewHeight = 0;
    private listCamera?: Cameras.Scene2D.Camera;
    /** Drag in progress on the list: the pointer, its y and the scroll offset when it started. */
    private drag: { id: number; startY: number; startScroll: number } | null = null;

    constructor() {
        super('Wordbook');
    }

    create() {
        const { width, height } = applyScreenSize(this);
        const cx = width / 2;
        this.cameras.main.setBackgroundColor(BG_COLOR);
        this.scroll = 0;
        this.drag = null;
        this.listCamera = undefined; // the Scene instance is reused

        let words = wordbook.load();
        if (import.meta.env.DEV) {
            // Dev-only QA aid: `?qawords=<n>` shows the first n words of the list so scrolling can be checked.
            const n = Number(new URLSearchParams(window.location.search).get('qawords'));
            if (n > 0) words = WORDS.slice(0, n).map((w) => w.en);
        }
        const rows = wordbookRows(words);
        addLabel(this, cx, TITLE_Y, '単語帳', FONT_RESULT_TITLE);
        addLabel(this, cx, COUNT_Y, formatWordbookCount(rows.length), FONT_RESULT, COLOR.accent);
        this.viewHeight = height - RESULT_LIST_BOTTOM_MARGIN - WORDBOOK_LIST_TOP;
        if (rows.length === 0) {
            const emptyY = WORDBOOK_LIST_TOP + this.viewHeight / 2;
            addLabel(this, cx, emptyY, 'まだ完成した単語が\nありません', FONT_RESULT, COLOR.muted);
        } else {
            this.buildList(rows);
        }

        // The notice first: it reports to the button below when it appears or goes away. The list camera draws
        // above the main camera, so it is hidden while the notice covers the screen.
        const buttons: ButtonHandle[] = [];
        this.guard = new RotateGuard(this, (active) => {
            this.listCamera?.setVisible(!active);
            buttons.forEach((b) => b.reset());
        });
        this.exit = new SceneExit(this);
        buttons.push(
            addButton(
                this,
                cx,
                height - RESULT_BUTTON_FROM_BOTTOM,
                'タイトルへ',
                () => this.back(),
                BUTTON_W,
                () => !this.guard.active,
            ),
        );
        onKeyDown(this, (key, event) => {
            // Escape has not closed the word book while an IME is on (the browser reports Process then).
            if (key === 'Escape' && event.key !== 'Escape') return;
            if (key === ' ' || key === 'Enter' || key === 'Escape') this.back();
        });
        onKeyDown(
            this,
            (key) => {
                if (this.guard.active) return;
                if (key === 'ArrowUp') this.scrollBy(-RESULT_ROW_H);
                if (key === 'ArrowDown') this.scrollBy(RESULT_ROW_H);
            },
            { allowRepeat: true },
        );
        this.input.on('pointerdown', this.onPointerDown, this);
        this.input.on('pointermove', this.onPointerMove, this);
        this.input.on('pointerup', this.endDrag, this);
        this.input.on('pointerupoutside', this.endDrag, this);
        this.input.on('wheel', this.onWheel, this);
        // Rotating the device re-decides the logical size (the Scene is rebuilt at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onPointerDown, this);
            this.input.off('pointermove', this.onPointerMove, this);
            this.input.off('pointerup', this.endDrag, this);
            this.input.off('pointerupoutside', this.endDrag, this);
            this.input.off('wheel', this.onWheel, this);
            this.scale.off(Scale.Events.RESIZE, this.onResize, this);
        });

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Wordbook' },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                scroll: { get: () => this.scroll },
                rows: { get: () => rows.length },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private back() {
        if (!this.guard.active) this.exit.to('Title');
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Wordbook');
    }

    private buildList(rows: { en: string; ja: string }[]) {
        this.contentHeight = rows.length * RESULT_ROW_H;
        rows.forEach((row, i) => {
            this.add
                .text(LIST_LEFT, LIST_WORLD_Y + i * RESULT_ROW_H, `${row.en.padEnd(9)} ${row.ja}`, {
                    fontFamily: MONO_FONT,
                    fontSize: `${FONT_RESULT}px`,
                    color: COLOR.text,
                })
                .setOrigin(0, 0);
        });
        // A camera whose window is the list region, looking at the list's world position.
        this.listCamera = this.cameras.add(0, WORDBOOK_LIST_TOP, SCREEN_WIDTH, this.viewHeight);
        this.applyScroll();
    }

    private scrollBy(delta: number) {
        this.scroll = clampScroll(this.scroll + delta, this.contentHeight, this.viewHeight);
        this.applyScroll();
    }

    private applyScroll() {
        this.listCamera?.setScroll(0, LIST_WORLD_Y + this.scroll);
    }

    private inList(p: Input.Pointer): boolean {
        return p.y >= WORDBOOK_LIST_TOP && p.y < WORDBOOK_LIST_TOP + this.viewHeight;
    }

    private onPointerDown(p: Input.Pointer) {
        // Only the first finger on the list drags; a drag whose finger is gone without a pointerup (cancelled
        // touch, rotate notice) is dropped first.
        if (this.drag && !isDragLive(this.drag.id, [this.input.mousePointer, ...this.input.manager.pointers])) {
            this.drag = null;
        }
        if (this.guard.active || this.drag || !this.inList(p)) return;
        this.drag = { id: p.id, startY: p.y, startScroll: this.scroll };
    }

    private onPointerMove(p: Input.Pointer) {
        if (!this.drag || p.id !== this.drag.id || !p.isDown || this.guard.active) return;
        this.scroll = clampScroll(this.drag.startScroll - (p.y - this.drag.startY), this.contentHeight, this.viewHeight);
        this.applyScroll();
    }

    private endDrag(p: Input.Pointer) {
        if (this.drag && p.id === this.drag.id) this.drag = null;
    }

    /** The wheel scrolls the list only while the pointer is over it, a fixed number of rows per notch. */
    private onWheel(p: Input.Pointer, _over: GameObjects.GameObject[], _dx: number, dy: number) {
        if (this.guard.active || !this.inList(p)) return;
        this.scrollBy(wheelStep(dy));
    }
}
