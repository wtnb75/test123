import { BestStore } from 'best-store';
import { GameObjects, Input, Scene } from 'phaser';
import { GAME_ID, recordScore } from '../logic/best';
import { hslToHex } from '../logic/color';
import { fadeAlpha, promptAlpha } from '../logic/effects';
import type { Layout } from '../logic/layout';
import { RESULT_TITLE_LABEL, resultTapTarget, resultTitleRect } from '../logic/resultButton';
import type { RunSummary } from '../logic/run';
import { setAfter } from '../logic/set';
import { PARAMS } from '../params';
import { MENU_HUE, UI_FONT, drawBackdrop } from './draw';
import { bindOrientation } from './orientation';

export class Result extends Scene {
    private summary!: RunSummary;
    private lockMs = 0;
    private shownMs = 0;
    private faded = false;
    private leaving = false;
    private layout!: Layout;
    private backdrop!: GameObjects.Graphics;
    private lines: GameObjects.Text[] = [];
    private titleBox!: GameObjects.Graphics;
    private titleLabel!: GameObjects.Text;
    // A field, not created in create(): without storage the best lives in this instance across retries.
    private readonly bestStore = new BestStore(GAME_ID);

    constructor() {
        super('Result');
    }

    init(data: RunSummary) {
        this.summary = data;
        this.lockMs = PARAMS.resultInputLockMs;
        this.shownMs = 0;
        this.faded = false;
        this.leaving = false;
    }

    create() {
        const s = this.summary;
        const style = (size: number, color: string) => ({ fontFamily: UI_FONT, fontSize: `${size}px`, color });
        this.backdrop = this.add.graphics();
        const fixed = [
            this.add.text(0, 0, s.won ? 'ALL CLEAR!' : 'TIME UP', style(64, s.won ? '#ffd166' : '#ff8a8a')),
            this.add.text(0, 0, `SET ${s.setNo}`, style(34, '#dfe6f5')),
            this.add.text(0, 0, `STAGE ${s.stage}/${PARAMS.stageCount}`, style(34, '#ffffff')),
            this.add.text(0, 0, `TIME ${s.score}`, style(34, '#ffffff')),
        ];
        // The best row is still mode only (docs/spec.md "自己ベスト（記録）"); motion mode shows no row.
        const best = recordScore(this.bestStore, s.mode, s.score);
        if (best) fixed.push(this.add.text(0, 0, best.text, style(34, best.isNew ? '#ffd166' : '#dfe6f5')));
        const prompt = this.add.text(0, 0, s.won ? 'TAP FOR NEXT SET' : 'TAP TO RETRY', style(36, '#ffffff'));
        this.lines = [...fixed, prompt];
        this.titleBox = this.add.graphics();
        this.titleLabel = this.add.text(0, 0, RESULT_TITLE_LABEL, style(PARAMS.resultTitleButton.size, '#ffffff'));
        // start invisible so the first rendered frame never shows the texts before the fade-in begins
        for (const t of this.lines) t.setOrigin(0.5).setAlpha(0);
        this.titleLabel.setOrigin(0.5).setAlpha(0);
        this.titleBox.setAlpha(0);

        this.place(bindOrientation(this, (layout) => this.place(layout)));
        this.input.on('pointerdown', this.onPointerDown, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointerDown, this));
        // Dev build only: a read-only snapshot for the browser QA scripts (scripts/qa); removed from production.
        if (import.meta.env.DEV) {
            Object.assign(window, {
                __qa: {
                    scene: 'Result',
                    mode: s.mode,
                    won: s.won,
                    score: s.score,
                    texts: this.lines.map((t) => t.text),
                },
            });
        }
    }

    update(_time: number, delta: number) {
        if (this.lockMs > 0) this.lockMs -= delta;
        // texts fade in; the prompt additionally breathes (the product of both factors)
        const fade = fadeAlpha(this.shownMs);
        const last = this.lines.length - 1;
        if (!this.faded) {
            for (let i = 0; i < last; i++) this.lines[i].setAlpha(fade);
            this.titleBox.setAlpha(fade);
            this.titleLabel.setAlpha(fade);
            this.faded = fade >= 1; // the fixed lines are at full opacity from now on
        }
        this.lines[last].setAlpha(fade * promptAlpha(this.shownMs));
        this.shownMs += delta;
    }

    private onPointerDown(pointer: Input.Pointer) {
        if (this.lockMs > 0 || this.leaving) return; // the first request wins
        this.leaving = true;
        if (resultTapTarget(this.layout.center, pointer.x, pointer.y) === 'title') {
            this.scene.start('Title');
            return;
        }
        // Clearing a set moves on to the next one; a failed set is replayed (same pictures).
        this.scene.start('Game', setAfter(this.summary));
    }

    private place(layout: Layout) {
        this.layout = layout;
        drawBackdrop(this.backdrop, layout.width, layout.height, MENU_HUE);
        const { x, y } = layout.center;
        // The best row sits between TIME (20) and the prompt (130); it is absent in motion mode.
        const offsets = [-170, -80, -30, 20, ...(this.lines.length > 5 ? [75] : []), 130];
        this.lines.forEach((t, i) => t.setPosition(x, y + offsets[i]));
        const b = resultTitleRect(layout.center);
        this.titleBox.clear();
        this.titleBox.fillStyle(hslToHex(MENU_HUE, 0.45, 0.32), 1);
        this.titleBox.fillRect(b.x, b.y, b.w, b.h);
        this.titleBox.lineStyle(3, 0xdfe6f5, 1);
        this.titleBox.strokeRect(b.x, b.y, b.w, b.h);
        this.titleLabel.setPosition(b.cx, b.cy);
    }
}
