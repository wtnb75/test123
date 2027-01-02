import { showGameListLink } from 'game-list-link';
import { onKeyDown } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { titleLayout, titleOptionCenters } from '../logic/layout';
import { PLAYER } from '../logic/rules';
import { readTitleChoice, TITLE_CHOICES, TWO_PLAYER, type TitleChoice, writeTitleChoice } from '../logic/titleChoice';
import { FIGURE_GAP, FIGURE_RADIUS, TITLE_FONT } from '../params';
import { ACCENT, addButton, addLabel, addMark, addTitleOption, applyScreenSize, TitleOption } from './ui';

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

        let selected: TitleChoice = readTitleChoice();
        const options: TitleOption[] = [];
        const select = (choice: TitleChoice) => {
            selected = choice;
            writeTitleChoice(choice);
            options.forEach((option) => option.setSelected(option.choice === selected));
        };
        titleOptionCenters().forEach((x, i) => {
            const choice = TITLE_CHOICES[i];
            options.push(addTitleOption(this, x, layout.levelY, choice, () => select(choice)));
        });
        options.forEach((option) => option.setSelected(option.choice === selected));

        const exit = new SceneExit(this);
        const start = () => {
            if (selected === TWO_PLAYER) exit.to('Play', { twoPlayer: true });
            else exit.to('Play', { cpuLevel: selected });
        };
        addButton(this, cx, layout.startY, 'START', start);
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') start();
        });

        if (import.meta.env.DEV) {
            (window as unknown as { __qa: unknown }).__qa = { scene: 'Title' };
        }
    }
}
