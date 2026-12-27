import { BestStore } from 'best-store';
import { GameObjects, Scene, type Types } from 'phaser';
import { GAME_ID, NEW_BEST_LABEL, formatBest, recordPlay } from '../logic/best';
import {
    BONUS_LABEL, NO_KILLS_LABEL, lineAlpha, normalizeBreakdown, tableLines, totalLabel,
    type BreakdownKind, type KindTally, type TableLine
} from '../logic/breakdown';
import { GAMEOVER_HINT_FADE } from '../logic/constants';
import {
    GAMEOVER_BEST_FONT_SIZE, GAMEOVER_COUNT_X, GAMEOVER_HEADER_FONT_SIZE, GAMEOVER_HINT_FONT_SIZE,
    GAMEOVER_NAME_X, GAMEOVER_POINTS_X, GAMEOVER_ROW_FONT_SIZE, GAMEOVER_TITLE_FONT_SIZE,
    GAMEOVER_TOTAL_FONT_SIZE, computeGameOverLayout
} from '../logic/gameOverLayout';
import { GAMEOVER_INPUT_LOCK, RetryInput, hintAlpha, inRect } from '../logic/retry';
import { KIND_COLORS, cssColor } from './colors';

const WHITE = '#ffffff';
const TITLE_COLOR = '#ff5252';
const HINT_COLOR = '#aaaaaa';
const BEST_COLOR = '#ffe680';
const NEW_BEST_COLOR = '#ff9f43';
const FONT = 'monospace';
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
    private titleRect = { left: 0, top: 0, width: 0, height: 0 };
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
        const table = tableLines(score, breakdown);
        const layout = computeGameOverLayout({ width: this.scale.width, height: this.scale.height }, table.length);
        const cx = layout.centerX;
        this.elapsed = 0;
        this.lines = [];
        this.retry = new RetryInput();

        this.add.text(cx, layout.headerY, 'GAME OVER', {
            fontFamily: FONT, fontSize: GAMEOVER_HEADER_FONT_SIZE, color: TITLE_COLOR
        }).setOrigin(0.5);

        const rowStyle = { fontFamily: FONT, fontSize: GAMEOVER_ROW_FONT_SIZE, color: WHITE };
        table.forEach((line, i) => {
            const slot = layout.rows[i];
            this.lines.push(this.addTableLine(line, slot.x, slot.y, rowStyle));
        });
        const totalLine: GameObjects.Text[] = [
            this.add.text(cx, layout.totalY, totalLabel(score), {
                fontFamily: FONT, fontSize: GAMEOVER_TOTAL_FONT_SIZE, color: WHITE
            }).setOrigin(0.5)
        ];
        totalLine.push(
            this.add.text(cx, layout.bestY, formatBest(best), {
                fontFamily: FONT, fontSize: GAMEOVER_BEST_FONT_SIZE, color: BEST_COLOR
            }).setOrigin(0.5)
        );
        if (isNew) {
            totalLine.push(
                this.add.text(cx, layout.newBestY, NEW_BEST_LABEL, {
                    fontFamily: FONT, fontSize: GAMEOVER_BEST_FONT_SIZE, color: NEW_BEST_COLOR
                }).setOrigin(0.5)
            );
        }
        this.lines.push(totalLine);
        // The NEW BEST! slot is kept free when it is not shown, so the hint and TITLE button do not move.
        this.hint = this.add.text(cx, layout.hintY, 'Press SPACE or tap to retry', {
            fontFamily: FONT, fontSize: GAMEOVER_HINT_FONT_SIZE, color: HINT_COLOR
        }).setOrigin(0.5);
        this.titleRect = {
            left: layout.titleLeft,
            top: layout.titleTop,
            width: layout.titleWidth,
            height: layout.titleHeight
        };
        this.titleFrame = this.add.rectangle(cx, layout.titleCenterY, layout.titleWidth, layout.titleHeight)
            .setStrokeStyle(2, 0xffffff);
        this.titleLabel = this.add.text(cx, layout.titleCenterY, 'TITLE', {
            fontFamily: FONT, fontSize: GAMEOVER_TITLE_FONT_SIZE, color: WHITE
        }).setOrigin(0.5);
        this.applyFade();

        const keyboard = this.input.keyboard!;
        keyboard.on('keydown', this.onKeyDown, this);
        this.input.on('pointerdown', this.onPointerDown, this);
        this.events.once('shutdown', () => {
            keyboard.off('keydown', this.onKeyDown, this);
            this.input.off('pointerdown', this.onPointerDown, this);
        });
    }

    /** The texts of one table line, in the name / count / points columns of the column centred at `columnX`. */
    private addTableLine(line: TableLine, columnX: number, y: number, style: Types.GameObjects.Text.TextStyle): GameObjects.Text[] {
        if (line.type === 'noKills') return [this.add.text(columnX + GAMEOVER_NAME_X, y, NO_KILLS_LABEL, style).setOrigin(0, 0.5)];
        if (line.type === 'bonus') {
            return [
                this.add.text(columnX + GAMEOVER_NAME_X, y, BONUS_LABEL, style).setOrigin(0, 0.5),
                this.add.text(columnX + GAMEOVER_POINTS_X, y, line.value, style).setOrigin(1, 0.5)
            ];
        }
        const { row } = line;
        return [
            this.add.text(columnX + GAMEOVER_NAME_X, y, row.name, { ...style, color: cssColor(KIND_COLORS[row.kind]) }).setOrigin(0, 0.5),
            this.add.text(columnX + GAMEOVER_COUNT_X, y, row.count, style).setOrigin(0, 0.5),
            this.add.text(columnX + GAMEOVER_POINTS_X, y, row.points, style).setOrigin(1, 0.5)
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
