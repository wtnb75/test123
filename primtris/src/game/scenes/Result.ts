import { resultInputReady } from 'input';
import { Input, Scene } from 'phaser';

import { BEST_FONT_PX, RESULT_BEST_Y_RATIO, bestBoard, resultBestText } from '../logic/best';
import {
    RESULT_TITLE_PX,
    resultKeyExit,
    resultTapExit,
    retryButtonRect,
    titleButtonRect,
    type ResultExit
} from '../logic/resultButtons';
import { breakdownText } from '../logic/scoring';

interface ResultData {
    score?: number;
    placed?: number;
    collateral?: number;
    streakBonus?: number;
    digitCount?: number;
    finalExpression?: string;
}

export class Result extends Scene
{
    private score = 0;
    private placed = 0;
    private collateral = 0;
    private streakBonus = 0;
    private digitCount = 2;
    private finalExpression = '';
    /** Milliseconds since Result started, summed from the frame deltas. */
    private shownMs = 0;

    constructor ()
    {
        super('Result');
    }

    init (data: ResultData)
    {
        this.score = data.score ?? 0;
        this.placed = data.placed ?? 0;
        this.collateral = data.collateral ?? 0;
        this.streakBonus = data.streakBonus ?? 0;
        this.digitCount = data.digitCount ?? 2;
        this.finalExpression = data.finalExpression ?? '';
    }

    create ()
    {
        const { width, height } = this.cameras.main;
        this.shownMs = 0;

        this.cameras.main.setBackgroundColor('#2b2d42');

        this.add.text(width / 2, height * 0.18, 'GAME OVER', {
            color: '#ef233c',
            fontFamily: 'sans-serif',
            fontSize: '42px',
            fontStyle: 'bold'
        }).setOrigin(0.5);

        // Recorded here only: create() runs once per entry.
        const record = bestBoard.record(this.digitCount, this.score);
        this.add.text(width / 2, height * RESULT_BEST_Y_RATIO, resultBestText(record), {
            align: 'center',
            color: record.isNew ? '#ffd166' : '#d7e3fc',
            fontFamily: 'sans-serif',
            fontSize: `${BEST_FONT_PX}px`,
            fontStyle: 'bold',
            lineSpacing: 6
        }).setOrigin(0.5);

        this.add.text(width / 2, height * 0.38, `SCORE\n${this.score}`, {
            align: 'center',
            color: '#edf2f4',
            fontFamily: 'sans-serif',
            fontSize: '28px',
            fontStyle: 'bold',
            lineSpacing: 12
        }).setOrigin(0.5);

        this.add.text(width / 2, height * 0.52, this.finalExpression, {
            align: 'center',
            color: '#ffd166',
            fontFamily: 'monospace',
            fontSize: '42px',
            fontStyle: 'bold',
            stroke: '#14213d',
            strokeThickness: 8,
            wordWrap: { width: width - 36 }
        }).setOrigin(0.5);

        this.add.text(width / 2, height * 0.66, breakdownText(this.placed, this.collateral, this.streakBonus), {
            align: 'center',
            color: '#d7e3fc',
            fontFamily: 'sans-serif',
            fontSize: '22px',
            lineSpacing: 12
        }).setOrigin(0.5);

        const retry = retryButtonRect(width, height);
        this.add.rectangle(retry.cx, retry.cy, retry.width, retry.height, 0x8ac926);
        this.add.text(retry.cx, retry.cy, 'RETRY', {
            color: '#14213d',
            fontFamily: 'sans-serif',
            fontSize: '28px',
            fontStyle: 'bold'
        }).setOrigin(0.5);

        const title = titleButtonRect(width, height);
        this.add.rectangle(title.cx, title.cy, title.width, title.height, 0x3a4a6b)
            .setStrokeStyle(2, 0xedf2f4);
        this.add.text(title.cx, title.cy, 'TITLE', {
            color: '#edf2f4',
            fontFamily: 'sans-serif',
            fontSize: `${RESULT_TITLE_PX}px`,
            fontStyle: 'bold'
        }).setOrigin(0.5);

        // The first request wins: a second input in the same frame is ignored.
        let leaving = false;
        const leave = (exit: ResultExit) => {
            if (leaving || !resultInputReady(this.shownMs)) return;
            leaving = true;
            if (exit === 'title') this.scene.start('Title');
            else this.scene.start('Game', { digitCount: this.digitCount });
        };

        const onTap = (pointer: Input.Pointer) => {
            leave(resultTapExit(width, height, pointer.x, pointer.y));
        };
        this.input.on('pointerdown', onTap);
        this.events.once('shutdown', () => this.input.off('pointerdown', onTap));
        const onKey = (event: KeyboardEvent) => {
            const exit = resultKeyExit(event.code);
            if (exit) leave(exit);
        };
        this.input.keyboard?.on('keydown', onKey);
        this.events.once('shutdown', () => this.input.keyboard?.off('keydown', onKey));
    }

    update (_time: number, delta: number)
    {
        this.shownMs += delta;
    }
}
