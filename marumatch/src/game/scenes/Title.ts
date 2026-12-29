import { showGameListLink } from 'game-list-link';
import { onKeyDown } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { titleLayout } from '../logic/layout';
import { PLAYER } from '../logic/rules';
import { FIGURE_GAP, FIGURE_RADIUS, TITLE_FONT } from '../params';
import { ACCENT, addButton, addLabel, addMark, applyScreenSize } from './ui';

export class Title extends Scene {
    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const { width, height } = applyScreenSize(this);
        const layout = titleLayout(height);
        const cx = width / 2;
        addLabel(this, cx, layout.nameY, '○×マッチ', TITLE_FONT);
        for (const i of [-1, 0, 1]) addMark(this, cx + i * FIGURE_GAP, layout.figureY, PLAYER, FIGURE_RADIUS);
        this.add.graphics()
            .lineStyle(14, ACCENT, 1)
            .lineBetween(cx - FIGURE_GAP, layout.figureY, cx + FIGURE_GAP, layout.figureY);

        const exit = new SceneExit(this);
        const start = () => exit.to('Play');
        addButton(this, cx, layout.startY, 'START', start);
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') start();
        });

        if (import.meta.env.DEV) {
            (window as unknown as { __qa: unknown }).__qa = { scene: 'Title' };
        }
    }
}
