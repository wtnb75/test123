import { resultInputReady } from 'input';
import { GameObjects, Scene } from 'phaser';
import { confettiPiece, headingScale } from '../logic/effects';
import type { LoseReason } from '../logic/round';
import { resultAction, RESULT_TITLE_RECT } from '../logic/resultInput';
import {
    clearHeading, fitFontSize, FIRST_STAGE, HEADING_MAX_SIZE, HEADING_MAX_WIDTH, resultPrompt, stageAfter,
} from '../logic/stage';
import { HEIGHT, P, WIDTH } from '../params';
import { SceneInput } from './SceneInput';

export interface ResultData {
    status: 'cleared' | 'lost';
    reason: LoseReason | null;
    maxHeight: number;
    /** The stage that was just played (docs/spec/stages.md). */
    stage: number;
}

const REASON_TEXT: Record<LoseReason, string> = {
    crushed: 'ミノに潰された',
    toppedOut: '積み上がりすぎた',
};

const TITLE_BUTTON_FILL = 0x3a4a6b;
const TITLE_BUTTON_STROKE = 0xffffff;
const TITLE_BUTTON_RADIUS = 12;
const CONFETTI_COLORS = [0xffe040, 0x00d0d0, 0xf05090, 0x40e070, 0xf08000, 0xffffff];

/**
 * Shown over the Game scene, which keeps running behind it (no progress, effects only): outcome, retry
 * and the way back to the Title.
 */
export class Result extends Scene {
    private outcome: ResultData = { status: 'lost', reason: null, maxHeight: 0, stage: FIRST_STAGE };
    private elapsed = 0;
    private controls!: SceneInput;
    private retryHint!: GameObjects.Text;
    private titleButton!: GameObjects.Container;
    private leaving = false;
    private heading!: GameObjects.Text;
    /** The confetti layer of a clear, while it lasts; null otherwise. */
    private confetti: GameObjects.Graphics | null = null;

    constructor() {
        super('Result');
    }

    init(data: ResultData): void {
        this.outcome = data;
    }

    create(): void {
        this.elapsed = 0;
        this.leaving = false;
        this.controls = new SceneInput(this);

        this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x000000, 0.65);
        const style = { fontFamily: 'sans-serif', color: '#ffffff', align: 'center' };
        const cleared = this.outcome.status === 'cleared';
        // In front of the dimmer and behind the texts and the button, which stay readable.
        this.confetti = cleared ? this.add.graphics() : null;

        const heading = this.add.text(WIDTH / 2, HEIGHT / 3, cleared ? clearHeading(this.outcome.stage) : 'ゲームオーバー', {
            ...style, fontSize: `${HEADING_MAX_SIZE}px`,
        }).setOrigin(0.5);
        if (cleared) {
            // "ステージ n クリア！" at 40 px is wider than the canvas: shrink it to fit (docs/spec/stages.md).
            heading.setFontSize(fitFontSize((size) => {
                heading.setFontSize(size);
                return heading.width;
            }, HEADING_MAX_WIDTH));
        }
        this.heading = heading;
        this.celebrate();
        if (!cleared) {
            const reason = this.outcome.reason ? REASON_TEXT[this.outcome.reason] : '';
            const goal = P.ROWS - P.GOAL_ROW;
            this.add.text(WIDTH / 2, HEIGHT / 3 + 56, `${reason}\n高さ ${this.outcome.maxHeight} / ${goal}`, {
                ...style, fontSize: '22px', lineSpacing: 8,
            }).setOrigin(0.5, 0);
        }
        this.retryHint = this.add.text(WIDTH / 2, (HEIGHT * 2) / 3, resultPrompt(cleared), {
            ...style, fontSize: '20px',
        }).setOrigin(0.5).setVisible(false);
        this.titleButton = this.createTitleButton(style).setVisible(false);

        if (import.meta.env.DEV) {
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Result', status: this.outcome.status, reason: this.outcome.reason,
                maxHeight: this.outcome.maxHeight, stage: this.outcome.stage,
            };
        }
    }

    update(_time: number, deltaMs: number): void {
        this.elapsed += deltaMs / 1000;
        // Runs during the lockout too: it is only a picture and takes no input.
        this.celebrate();
        // Presses are always consumed, so one made during the lockout can't fire an action afterwards.
        const accepting = resultInputReady(this.elapsed * 1000);
        const action = resultAction(this.controls.read(), accepting, this.outcome.status === 'cleared');
        if (!accepting) return;
        this.retryHint.setVisible(true);
        this.titleButton.setVisible(true);
        if (action === null || this.leaving) return;
        this.leaving = true;
        if (action === 'retry' || action === 'next') {
            const stage = stageAfter(action === 'next' ? 'next' : 'again', this.outcome.stage);
            this.scene.start('Game', { stage });
        } else {
            // Game runs on behind the Result: stop it so nothing of the finished run outlives the Title.
            this.scene.stop('Game');
            this.scene.start('Title');
        }
    }

    /** Draws the clear celebration at the current time and drops it when it is over (docs/spec/effects.md). */
    private celebrate(): void {
        const g = this.confetti;
        if (g === null) return;
        this.heading.setScale(headingScale(this.elapsed));
        if (this.elapsed >= P.CLEAR_CONFETTI_TIME) {
            g.destroy();
            this.confetti = null;
            return;
        }
        g.clear();
        const size = P.CLEAR_CONFETTI_SIZE;
        for (let i = 0; i < P.CLEAR_CONFETTI_COUNT; i++) {
            const piece = confettiPiece(i, this.elapsed);
            g.fillStyle(CONFETTI_COLORS[i % CONFETTI_COLORS.length], piece.alpha)
                .fillRect(WIDTH / 2 + piece.x - size / 2, HEIGHT / 3 + piece.y - size / 2, size, size);
        }
    }

    /** The "back to Title" button (docs/spec.md "Result Scene"): a drawing only, the press is routed by `resultAction`. */
    private createTitleButton(style: { fontFamily: string; color: string; align: string }): GameObjects.Container {
        const r = RESULT_TITLE_RECT;
        const box = this.add.graphics()
            .fillStyle(TITLE_BUTTON_FILL, 1)
            .fillRoundedRect(r.x, r.y, r.width, r.height, TITLE_BUTTON_RADIUS)
            .lineStyle(2, TITLE_BUTTON_STROKE, 1)
            .strokeRoundedRect(r.x, r.y, r.width, r.height, TITLE_BUTTON_RADIUS);
        const label = this.add.text(P.RESULT_TITLE_X, P.RESULT_TITLE_Y, 'タイトルへ（T）', {
            ...style, fontSize: '24px',
        }).setOrigin(0.5);
        return this.add.container(0, 0, [box, label]);
    }
}
