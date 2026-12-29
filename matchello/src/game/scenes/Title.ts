import { showGameListLink } from 'game-list-link';
import { onKeyDown } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { TITLE, TITLE_ARROW_RADIUS, titleLayout, titleNeedsRebuild } from '../logic/layout';
import { BLACK, WHITE } from '../logic/rules';
import { MOVE_MS, TITLE_SWAP_PERIOD_MS } from '../params';
import { addButton, addLabel, addRotateOverlay, addStone, applyScreenSize, drawSwapArrows } from './ui';

export class Title extends Scene {
    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const size = applyScreenSize(this);
        const cx = size.width / 2;
        const { nameY, figureY, startY } = titleLayout(size.height);
        addLabel(this, cx, nameY, 'MATCHELLO', TITLE.nameFont);

        // Added first, so that the swapping stones pass in front of the arrows.
        drawSwapArrows(this.add.graphics(), cx, figureY, TITLE_ARROW_RADIUS);
        const black = addStone(this, TITLE.blackX, figureY, TITLE.stoneRadius, BLACK);
        const white = addStone(this, TITLE.whiteX, figureY, TITLE.stoneRadius, WHITE);
        this.time.addEvent({
            delay: TITLE_SWAP_PERIOD_MS,
            loop: true,
            callback: () => {
                this.tweens.add({ targets: black, x: white.x, duration: MOVE_MS });
                this.tweens.add({ targets: white, x: black.x, duration: MOVE_MS });
            },
        });

        const exit = new SceneExit(this);
        const start = () => exit.to('Play');
        const button = { width: TITLE.startWidth, height: TITLE.startHeight, font: TITLE.startFont };
        addButton(this, cx, startY, button, 'START', start);
        // The layout depends on the height, so rebuild when the viewport asks for another one.
        const overlay = addRotateOverlay(this, size, (width, height) => {
            // Through `exit`, so that it cannot run on top of a START in the same frame.
            if (titleNeedsRebuild(width, height, size.height)) exit.to('Title');
        });
        onKeyDown(this, (key) => {
            if (!overlay.visible && (key === ' ' || key === 'Enter')) start();
        });

        if (import.meta.env.DEV) {
            (window as unknown as { __qa: unknown }).__qa = { scene: 'Title' };
        }
    }
}
