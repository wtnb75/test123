import { BestStore } from 'best-store';
import { GameObjects, Scene, type Types } from 'phaser';
import { GAME_ID, NEW_BEST_LABEL, formatBest, recordPlay } from '../logic/best';
import {
    BONUS_LABEL, NO_KILLS_LABEL, lineAlpha, normalizeBreakdown, tableLines, totalLabel,
    type BreakdownKind, type KindTally, type TableLine
} from '../logic/breakdown';
import { GAMEOVER_HINT_FADE, GAMEOVER_TITLE_H, GAMEOVER_TITLE_OFFSET, GAMEOVER_TITLE_W } from '../logic/constants';
import { GAMEOVER_INPUT_LOCK, RetryInput, hintAlpha, inRect } from '../logic/retry';
import { KIND_COLORS, cssColor } from './colors';

const WHITE = '#ffffff';
const TITLE_COLOR = '#ff5252';
const HINT_COLOR = '#aaaaaa';
const BEST_COLOR = '#ffe680';
const NEW_BEST_COLOR = '#ff9f43';
const FONT = 'monospace';
const ROW_FONT_SIZE = 26;
const TOTAL_FONT_SIZE = 40;
const BEST_FONT_SIZE = 30;
const ROW_SPACING = 38;
/** Height the table may take; a long one is packed tighter so the TITLE button still fits the shortest screen (768 high). */
const TABLE_HEIGHT = 310;
/** Vertical anchors relative to the screen centre: header, table top, and the gaps below the table. */
const HEADER_TOP_OFFSET = 280;
const TABLE_TOP_OFFSET = 200;
const GAP_TABLE_TO_TOTAL = 16;
const GAP_TOTAL_TO_BEST = 50;
const GAP_BEST_TO_NEW_BEST = 40;
const GAP_NEW_BEST_TO_HINT = 44;
/** Column anchors relative to the screen centre: name (left-aligned), count, points (right-aligned). */
const NAME_X = -230;
const COUNT_X = -10;
const POINTS_X = 230;
/** Seconds after which the breakdown lines and the retry hint no longer change. */
const FADES_DONE_AT = GAMEOVER_INPUT_LOCK + GAMEOVER_HINT_FADE;
/** The best is recorded once per game-over screen; one instance keeps the memory fallback across plays. */
const bestStore = new BestStore(GAME_ID);

interface GameOverData {
    score?: number;
    breakdown?: Partial<Record<BreakdownKind, Partial<KindTally>>>;
}

export class GameOver extends Scene {
    /** Seconds since the screen opened, driving the staggered fade-in. */
    private elapsed = 0;
    /** The texts of each staggered line (shown kind rows or NO KILLS, the bonus, the total, BEST / NEW BEST!), faded together. */
    private lines: GameObjects.Text[][] = [];
    private hint!: GameObjects.Text;
    /** The TITLE button: its rectangle (for the tap routing) and the parts drawn for it, faded with the hint. */
    private titleRect = { left: 0, top: 0, width: GAMEOVER_TITLE_W, height: GAMEOVER_TITLE_H };
    private titleFrame!: GameObjects.Rectangle;
    private titleLabel!: GameObjects.Text;
    private retry = new RetryInput();

    constructor() {
        super('GameOver');
    }

    create(data: GameOverData) {
        const score = data?.score ?? 0;
        const breakdown = normalizeBreakdown(data?.breakdown);
        const { best, isNew } = recordPlay(bestStore, { score });
        const cx = this.scale.width / 2;
        const cy = this.scale.height / 2;
        this.elapsed = 0;
        this.lines = [];
        this.retry = new RetryInput();

        this.add.text(cx, cy - HEADER_TOP_OFFSET, 'GAME OVER', { fontFamily: FONT, fontSize: 56, color: TITLE_COLOR }).setOrigin(0.5);

        const rowStyle = { fontFamily: FONT, fontSize: ROW_FONT_SIZE, color: WHITE };
        let y = cy - TABLE_TOP_OFFSET;
        const table = tableLines(score, breakdown);
        const spacing = Math.min(ROW_SPACING, Math.floor(TABLE_HEIGHT / table.length));
        for (const line of table) {
            this.lines.push(this.addTableLine(line, cx, y, rowStyle));
            y += spacing;
        }
        y += GAP_TABLE_TO_TOTAL;
        const totalLine: GameObjects.Text[] = [
            this.add.text(cx, y, totalLabel(score), { fontFamily: FONT, fontSize: TOTAL_FONT_SIZE, color: WHITE }).setOrigin(0.5)
        ];
        const bestY = y + GAP_TOTAL_TO_BEST;
        totalLine.push(
            this.add.text(cx, bestY, formatBest(best), { fontFamily: FONT, fontSize: BEST_FONT_SIZE, color: BEST_COLOR }).setOrigin(0.5)
        );
        if (isNew) {
            const newBestY = bestY + GAP_BEST_TO_NEW_BEST;
            totalLine.push(
                this.add.text(cx, newBestY, NEW_BEST_LABEL, { fontFamily: FONT, fontSize: BEST_FONT_SIZE, color: NEW_BEST_COLOR })
                    .setOrigin(0.5)
            );
        }
        this.lines.push(totalLine);
        // The NEW BEST! slot is kept free when it is not shown, so the hint and TITLE button do not move.
        const hintY = bestY + GAP_BEST_TO_NEW_BEST + GAP_NEW_BEST_TO_HINT;
        this.hint = this.add.text(cx, hintY, 'Press SPACE or tap to retry', { fontFamily: FONT, fontSize: 22, color: HINT_COLOR })
            .setOrigin(0.5);
        // TITLE sits GAMEOVER_TITLE_OFFSET below the hint's centre; its rectangle is centred on x
        const titleCentreY = hintY + GAMEOVER_TITLE_OFFSET;
        this.titleRect = {
            left: cx - GAMEOVER_TITLE_W / 2,
            top: titleCentreY - GAMEOVER_TITLE_H / 2,
            width: GAMEOVER_TITLE_W,
            height: GAMEOVER_TITLE_H
        };
        this.titleFrame = this.add.rectangle(cx, titleCentreY, GAMEOVER_TITLE_W, GAMEOVER_TITLE_H).setStrokeStyle(2, 0xffffff);
        this.titleLabel = this.add.text(cx, titleCentreY, 'TITLE', { fontFamily: FONT, fontSize: 22, color: WHITE }).setOrigin(0.5);
        this.applyFade();

        const keyboard = this.input.keyboard!;
        keyboard.on('keydown', this.onKeyDown, this);
        this.input.on('pointerdown', this.onPointerDown, this);
        this.events.once('shutdown', () => {
            keyboard.off('keydown', this.onKeyDown, this);
            this.input.off('pointerdown', this.onPointerDown, this);
        });
    }

    /** The texts of one table line, in the name / count / points columns. */
    private addTableLine(line: TableLine, cx: number, y: number, style: Types.GameObjects.Text.TextStyle): GameObjects.Text[] {
        if (line.type === 'noKills') return [this.add.text(cx + NAME_X, y, NO_KILLS_LABEL, style).setOrigin(0, 0.5)];
        if (line.type === 'bonus') {
            return [
                this.add.text(cx + NAME_X, y, BONUS_LABEL, style).setOrigin(0, 0.5),
                this.add.text(cx + POINTS_X, y, line.value, style).setOrigin(1, 0.5)
            ];
        }
        const { row } = line;
        return [
            this.add.text(cx + NAME_X, y, row.name, { ...style, color: cssColor(KIND_COLORS[row.kind]) }).setOrigin(0, 0.5),
            this.add.text(cx + COUNT_X, y, row.count, style).setOrigin(0, 0.5),
            this.add.text(cx + POINTS_X, y, row.points, style).setOrigin(1, 0.5)
        ];
    }

    update(_time: number, delta: number) {
        // Once every line and the hint are fully shown the fade stops; elapsed then stays past the lock.
        if (this.elapsed < FADES_DONE_AT) {
            this.elapsed += delta / 1000;
            this.applyFade();
        }
        const exit = this.retry.resolveExit(this.elapsed);
        if (exit === 'title') this.scene.start('Title');
        else if (exit === 'game') this.scene.start('Game');
    }

    private onKeyDown(event: KeyboardEvent) {
        this.retry.keyDown(event.keyCode, event.repeat);
    }

    private onPointerDown(pointer: Phaser.Input.Pointer) {
        const r = this.titleRect;
        this.retry.pointerDown(inRect(pointer.x, pointer.y, r.left, r.top, r.width, r.height));
    }

    private applyFade() {
        this.lines.forEach((texts, i) => {
            const alpha = lineAlpha(this.elapsed, i);
            for (const t of texts) t.setAlpha(alpha);
        });
        const hint = hintAlpha(this.elapsed);
        this.hint.setAlpha(hint);
        // the TITLE button appears with the hint, so it is hidden during the input lock too
        this.titleFrame.setAlpha(hint);
        this.titleLabel.setAlpha(hint);
    }
}
