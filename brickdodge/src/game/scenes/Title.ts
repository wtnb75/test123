import { Scene } from 'phaser';
import type { GameObjects, Input } from 'phaser';
import { showGameListLink } from 'game-list-link';
import { loadBest } from '../logic/best';
import { isForPage } from '../logic/controls';
import { MAIN_FONT, TITLE_LAYOUT, titleOffset } from '../logic/layout';
import {
    FIGURE_BLOCK_BOTTOM,
    FIGURE_BLOCK_H,
    FIGURE_BLOCK_TOP,
    FIGURE_BLOCK_W,
    FIGURE_COLS,
    FIGURE_EXIT_BOTTOM,
    FIGURE_PADDLE_H,
    FIGURE_PADDLE_W,
    FIGURE_PADDLE_Y,
    FIGURE_ROWS,
    figureActAt,
    figureAt,
} from '../logic/titleFigure';
import { GAME_NAME, POPUP_COLORS, bestText } from '../logic/wordless';
import { BALL_RADIUS, PLAYER_H, PLAYER_W, SCREEN_WIDTH } from '../params';
import { addLabel, applyScreenSize, listen } from './ui';

const START_FONT_SIZE = 60;
const POPUP_FONT_SIZE = 32;
/** The first two row colours of the game's blocks. */
const FIGURE_ROW_COLORS = [0xe57373, 0xffb74d];
const EXIT_FILL = 0x3b0d0d;
const PADDLE_FILL = 0xffffff;
const BALL_FILL = 0xffeb3b;
const PLAYER_FILL = 0x00e5ff;

export class Title extends Scene {
    private figureGfx!: GameObjects.Graphics;
    private popupText!: GameObjects.Text;
    /** Milliseconds since the Title opened, driving the looping figure. */
    private figureMs = 0;

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        applyScreenSize(this);
        const cx = SCREEN_WIDTH / 2;
        const dy = titleOffset(this.scale.height);
        addLabel(this, cx, TITLE_LAYOUT.nameY + dy, GAME_NAME, TITLE_LAYOUT.nameSize, '#00e5ff');
        this.figureGfx = this.add.graphics();
        this.popupText = addLabel(this, 0, 0, '', POPUP_FONT_SIZE).setVisible(false);
        const best = loadBest();
        if (best !== null) addLabel(this, cx, TITLE_LAYOUT.bestY + dy, bestText(best), MAIN_FONT, '#ffeb3b');

        this.figureMs = 0;
        this.drawFigure();
        if (import.meta.env.DEV) {
            // QA only: which act of the moving figure is showing (docs/spec.md "Title").
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => {
                    const figure = figureActAt(this.figureMs);
                    return { scene: 'Title', figureAct: figure.act, figureU: figure.u };
                },
            });
        }

        const start = () => {
            // A still-focused game-list link would take Enter away from the game.
            (document.activeElement as HTMLElement | null)?.blur();
            this.scene.start('Game');
        };

        const button = this.add
            .rectangle(cx, TITLE_LAYOUT.startY + dy, TITLE_LAYOUT.startW, TITLE_LAYOUT.startH, 0x2e7d32)
            .setInteractive();
        addLabel(this, cx, TITLE_LAYOUT.startY + dy, 'START', START_FONT_SIZE);
        // Start on release, so that the finger is not carried into the game.
        let pressed = false;
        button.on('pointerdown', (pointer: Input.Pointer) => (pressed = pointer.button === 0));
        button.on('pointerout', () => (pressed = false));
        button.on('pointerup', () => {
            if (pressed) start();
        });
        listen(this, 'keydown', (event) => {
            if (isForPage(event) || event.repeat || (event.code !== 'Space' && event.code !== 'Enter')) return;
            event.preventDefault();
            start();
        });
    }

    update(_time: number, delta: number) {
        this.figureMs += delta;
        this.drawFigure();
    }

    /** Draws the small looping figure (stomp, step over, escape) from the pure frame at `figureMs`. */
    private drawFigure() {
        const g = this.figureGfx;
        g.clear();
        const cx = SCREEN_WIDTH / 2;
        const cy = TITLE_LAYOUT.figureY + titleOffset(this.scale.height);
        const frame = figureAt(this.figureMs);
        const boardW = FIGURE_COLS * FIGURE_BLOCK_W;
        const left = cx - boardW / 2;
        // The dark red exit below the blocks.
        g.fillStyle(EXIT_FILL).fillRect(left, cy + FIGURE_BLOCK_BOTTOM, boardW, FIGURE_EXIT_BOTTOM - FIGURE_BLOCK_BOTTOM);
        for (let row = 0; row < FIGURE_ROWS; row++) {
            for (let col = 0; col < FIGURE_COLS; col++) {
                if (!frame.blocks[row][col]) continue;
                const x = left + col * FIGURE_BLOCK_W;
                const y = cy + FIGURE_BLOCK_TOP + row * FIGURE_BLOCK_H;
                g.fillStyle(FIGURE_ROW_COLORS[row]).fillRect(x + 1, y + 1, FIGURE_BLOCK_W - 2, FIGURE_BLOCK_H - 2);
            }
        }
        g.fillStyle(PADDLE_FILL).fillRect(
            cx - FIGURE_PADDLE_W / 2,
            cy + FIGURE_PADDLE_Y - FIGURE_PADDLE_H / 2,
            FIGURE_PADDLE_W,
            FIGURE_PADDLE_H,
        );
        if (frame.ball) {
            g.fillStyle(BALL_FILL).fillCircle(cx + frame.ball.x, cy + frame.ball.y, BALL_RADIUS);
        }
        g.fillStyle(PLAYER_FILL).fillRect(
            cx + frame.player.x - PLAYER_W / 2,
            cy + frame.player.y - PLAYER_H / 2,
            PLAYER_W,
            PLAYER_H,
        );
        if (frame.arrow) {
            const ax = cx + 90;
            const top = cy + 100;
            g.fillStyle(PADDLE_FILL);
            g.fillRect(ax - 3, top, 6, 22);
            g.fillTriangle(ax - 12, top + 22, ax + 12, top + 22, ax, top + 40);
        }
        if (frame.popup) {
            this.popupText
                .setVisible(true)
                .setText(frame.popup.text)
                .setColor(frame.act === 'stomp' ? POPUP_COLORS.stomp : POPUP_COLORS.stepOver)
                .setPosition(cx + frame.popup.x, cy + frame.popup.y);
        } else {
            this.popupText.setVisible(false);
        }
    }
}
