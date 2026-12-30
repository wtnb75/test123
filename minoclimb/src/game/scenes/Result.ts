import { resultInputReady } from 'input';
import { GameObjects, Scene } from 'phaser';
import {
    ART_WHITE, drawShapes, lossReasonArt, resultPromptArt, titleButtonArt, TITLE_BUTTON_FILL, type ArtLabel,
} from '../logic/art';
import { confettiPiece, headingScale } from '../logic/effects';
import { resultAction, RESULT_TITLE_RECT } from '../logic/resultInput';
import type { LoseReason } from '../logic/round';
import {
    clearHeading, fitFontSize, FIRST_STAGE, GAME_OVER_HEADING, HEADING_MAX_SIZE, HEADING_MAX_WIDTH, heightText,
    stageAfter,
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

const TITLE_BUTTON_RADIUS = 12;
const CONFETTI_COLORS = [0xffe040, 0x00d0d0, 0xf05090, 0x40e070, 0xf08000, 0xffffff];

const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#ffffff', align: 'center' as const };

/**
 * Shown over the Game scene, which keeps running behind it (no progress, effects only): outcome, retry
 * and the way back to the Title.
 */
export class Result extends Scene {
    private outcome: ResultData = { status: 'lost', reason: null, maxHeight: 0, stage: FIRST_STAGE };
    private elapsed = 0;
    private controls!: SceneInput;
    private prompt!: GameObjects.Container;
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
        const cleared = this.outcome.status === 'cleared';
        // In front of the dimmer and behind the texts and the button, which stay readable.
        this.confetti = cleared ? this.add.graphics() : null;

        const heading = this.add.text(WIDTH / 2, HEIGHT / 3, cleared ? clearHeading(this.outcome.stage) : GAME_OVER_HEADING, {
            ...TEXT_STYLE, fontSize: `${HEADING_MAX_SIZE}px`,
        }).setOrigin(0.5);
        if (cleared) {
            // A long cleared heading (many digits) shrinks to fit the canvas (docs/spec/stages.md).
            heading.setFontSize(fitFontSize((size) => {
                heading.setFontSize(size);
                return heading.width;
            }, HEADING_MAX_WIDTH));
        }
        this.heading = heading;
        this.celebrate();
        if (!cleared) {
            if (this.outcome.reason) {
                const art = this.add.graphics();
                drawShapes(art, lossReasonArt(this.outcome.reason));
            }
            this.add.text(WIDTH / 2, P.RESULT_HEIGHT_Y, heightText(this.outcome.maxHeight, P.ROWS - P.GOAL_ROW), {
                ...TEXT_STYLE, fontSize: '22px',
            }).setOrigin(0.5);
        }
        this.prompt = this.createPrompt(cleared).setVisible(false);
        this.titleButton = this.createTitleButton().setVisible(false);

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
        this.prompt.setVisible(true);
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

    /** A text label of the wordless art (numbers, symbols and common English words only). */
    private addLabel(label: ArtLabel): GameObjects.Text {
        return this.add.text(label.x, label.y, label.text, {
            ...TEXT_STYLE, fontSize: `${label.size}px`, fontStyle: label.bold ? 'bold' : 'normal',
        }).setOrigin(0.5);
    }

    /** The retry / next-stage prompt (docs/spec/result-screen.md): a tap icon, the action word and keycaps. */
    private createPrompt(cleared: boolean): GameObjects.Container {
        const art = resultPromptArt(cleared);
        const g = this.add.graphics();
        drawShapes(g, art.shapes);
        return this.add.container(0, 0, [g, ...art.labels.map((label) => this.addLabel(label))]);
    }

    /** The "back to Title" button (docs/spec.md "Result Scene"): a drawing only, the press is routed by `resultAction`. */
    private createTitleButton(): GameObjects.Container {
        const r = RESULT_TITLE_RECT;
        const box = this.add.graphics()
            .fillStyle(TITLE_BUTTON_FILL, 1)
            .fillRoundedRect(r.x, r.y, r.width, r.height, TITLE_BUTTON_RADIUS)
            .lineStyle(2, ART_WHITE, 1)
            .strokeRoundedRect(r.x, r.y, r.width, r.height, TITLE_BUTTON_RADIUS);
        const art = titleButtonArt();
        const icon = this.add.graphics();
        drawShapes(icon, art.shapes);
        return this.add.container(0, 0, [box, icon, ...art.labels.map((label) => this.addLabel(label))]);
    }
}
