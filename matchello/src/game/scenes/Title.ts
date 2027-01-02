import { showGameListLink } from 'game-list-link';
import { onKeyDown } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { readBoardSize, writeBoardSize } from '../logic/boardSize';
import { readCpuLevel, writeCpuLevel } from '../logic/cpuLevel';
import {
    opponentChoiceCenters, sizeChoiceCenters, TITLE, TITLE_ARROW_RADIUS, titleLayout, titleNeedsRebuild,
} from '../logic/layout';
import { BLACK, WHITE } from '../logic/rules';
import { readTwoPlayers, writeTwoPlayers } from '../logic/twoPlayers';
import {
    BOARD_SIZES, type BoardSize, type CpuLevel, MOVE_MS, OPPONENT_CHOICES, type OpponentChoice, TWO_PLAYERS, TITLE_SWAP_PERIOD_MS,
} from '../params';
import {
    addButton, addLabel, addOpponentOption, addRotateOverlay, addSizeOption, addStone, applyScreenSize, drawChip, drawSwapArrows,
    OpponentOption, SizeOption,
} from './ui';

export class Title extends Scene {
    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const size = applyScreenSize(this);
        const cx = size.width / 2;
        const { nameY, levelY, figureY, sizeY, startY } = titleLayout(size.height);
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

        let selectedLevel: CpuLevel = readCpuLevel();
        let twoPlayers = readTwoPlayers();
        const levelCenters = opponentChoiceCenters(cx);
        // A chip on the left marks the row as the opponent choice rather than another board choice.
        drawChip(this.add.graphics(), levelCenters[0] - TITLE.levelButton.size / 2 - 32, levelY, 32);
        const levelOptions: OpponentOption[] = [];
        const selectedChoice = (): OpponentChoice => (twoPlayers ? TWO_PLAYERS : selectedLevel);
        const refreshLevels = () => {
            levelOptions.forEach((option) => option.setSelected(option.choice === selectedChoice()));
        };
        const selectLevel = (choice: OpponentChoice) => {
            if (choice === TWO_PLAYERS) {
                twoPlayers = true;
                writeTwoPlayers(true);
            } else {
                twoPlayers = false;
                selectedLevel = choice;
                writeCpuLevel(choice);
                writeTwoPlayers(false);
            }
            refreshLevels();
        };
        OPPONENT_CHOICES.forEach((choice, i) => {
            levelOptions.push(addOpponentOption(this, levelCenters[i], levelY, choice, () => selectLevel(choice)));
        });
        refreshLevels();

        let selected: BoardSize = readBoardSize();
        const centers = sizeChoiceCenters(cx);
        const options: SizeOption[] = [];
        const select = (picked: BoardSize) => {
            selected = picked;
            writeBoardSize(picked);
            options.forEach((option) => option.setSelected(option.size === selected));
        };
        BOARD_SIZES.forEach((boardSize, i) => {
            options.push(addSizeOption(this, centers[i], sizeY, boardSize, () => select(boardSize)));
        });
        options.forEach((option) => option.setSelected(option.size === selected));

        const exit = new SceneExit(this);
        const start = () => exit.to('Play', { size: selected, level: selectedLevel, two: twoPlayers });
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
