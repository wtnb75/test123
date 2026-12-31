import { Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import { C, FONT } from '../palette';
import {
    computeDemoBoardLayout,
    createDemoGame,
    DEMO_OPTIONS,
    DEMO_TURNS,
    describeDemo,
    TITLE_LAYOUT,
    type DemoAction,
    type DemoDetail,
    type DemoState
} from '../titleDemo';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';
import { DEV_MAX_LEVEL, progressStore } from '../logic';
import { MARKER_COLORS, titleStart, titleTagline, type TitleStart } from '../wordless';
import { createChip, layoutChipRow, type Chip } from './icons';

const CENTER_X = 240;
const HEADER_LINE_GAP = 24;
const PANEL_WIDTH = 476;
const BAND_WIDTH = 472;
const BAND_HEIGHT = 48;
const HEADER_FONT_SIZE = 18;
const HEADER_CHIP_LAYOUT = { iconSize: 18, iconGap: 6, chipGap: 18 } as const;

interface DemoButton {
    box: GameObjects.Rectangle;
    label: GameObjects.Text;
}

interface DemoRow {
    value: GameObjects.Text;
    buttons: DemoButton[];
}

export class Title extends Scene {
    private runner: TitleDemoRunner<DemoState, DemoAction, DemoDetail> | null = null;
    private block: GameObjects.Container | null = null;
    private headerTopChips: Chip[] = [];
    private headerCurrentChip!: Chip;
    private headerTopY = 0;
    private statusText!: GameObjects.Text;
    private rows: DemoRow[] = [];
    private primaryStartLevel = 1;
    private readonly onStartKey = (): void => {
        this.startGame(this.primaryStartLevel);
    };

    constructor() {
        super('Title');
    }

    create(): void {
        showGameListLink(this);
        this.cameras.main.setBackgroundColor(C.BG);
        this.rows = [];

        this.add.text(CENTER_X, TITLE_LAYOUT.nameY, 'Calc Rush', {
            fontFamily: FONT, fontSize: '48px', fontStyle: 'bold', color: C.TEXT
        }).setOrigin(0.5);
        this.buildTagline();
        this.buildStartButtons(titleStart(progressStore.load()));
        this.buildDemo();

        const keyboard = this.input.keyboard;
        // Space must not scroll the page; the capture belongs to the KeyboardManager, so it is released on shutdown.
        keyboard?.addCapture('SPACE');
        keyboard?.on('keydown-ENTER', this.onStartKey);
        keyboard?.on('keydown-SPACE', this.onStartKey);
        this.events.once('shutdown', () => {
            keyboard?.removeCapture('SPACE');
            keyboard?.off('keydown-ENTER', this.onStartKey);
            keyboard?.off('keydown-SPACE', this.onStartKey);
        });

        this.runner = new TitleDemoRunner(createDemoGame(Math.random), DEMO_OPTIONS);
        this.renderDemo();
    }

    update(_time: number, delta: number): void {
        const runner = this.runner;

        if (runner === null || runner.leaving) {
            return;
        }

        const event = runner.update(delta);

        if (event !== null) {
            this.renderDemo();
        }

        this.block?.setAlpha(runner.opacity());

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the Title and its demo (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Title',
                demoVisible: true,
                demoPhase: runner.director.phase,
                demoRounds: runner.director.rounds,
                demoRows: runner.state.progress.rows.filter((row) => row.selected !== null).length,
                demoWrong: runner.state.wrong
            };
        }
    }

    /** The pictogram line under the name: a target and a clock with 60 (no words). */
    private buildTagline(): void {
        const chips = titleTagline().map((view) => {
            const chip = createChip(this, view.marker, {
                fontSize: 20, color: C.SUB, iconSize: 26, iconColor: MARKER_COLORS[view.marker]
            });
            chip.text.setText(view.text);
            return chip;
        });
        layoutChipRow(chips, CENTER_X, TITLE_LAYOUT.taglineY - 12, 20, { iconSize: 26, iconGap: 8, chipGap: 24 });
    }

    private buildStartButtons(start: TitleStart): void {
        this.primaryStartLevel = start.primary.level;
        const button = (x: number, y: number, width: number, height: number, label: string, level: number, fill: number): void => {
            this.add.rectangle(x, y, width, height, fill)
                .setInteractive({ useHandCursor: true })
                .on('pointerdown', () => this.startGame(level));
            this.add.text(x, y, label, {
                fontFamily: FONT, fontSize: '28px', color: '#f8fafc'
            }).setOrigin(0.5);
        };
        const { startY, startWidth, startHeight, resumeY, resumeWidth, resumeHeight, resumePrimaryX, resumeSecondaryX } = TITLE_LAYOUT;
        if (start.secondary === null) {
            button(CENTER_X, startY, startWidth, startHeight, start.primary.label, start.primary.level, C.BTN);
            return;
        }
        button(resumePrimaryX, resumeY, resumeWidth, resumeHeight, start.primary.label, start.primary.level, C.BTN);
        button(resumeSecondaryX, resumeY, resumeWidth, resumeHeight, start.secondary.label, start.secondary.level, C.UNSELECTED);
    }

    /** The demo board is built once (a Container, so one alpha fades it) and redrawn on each event. */
    private buildDemo(): void {
        const layout = computeDemoBoardLayout();
        const { buttonCenters, buttonWidth, buttonHeight, valueX } = TITLE_LAYOUT;
        const parts: GameObjects.GameObject[] = [];
        this.headerTopY = layout.blockTop;

        const headerChip = (marker: 'target' | 'start' | 'current'): Chip => createChip(this, marker, {
            fontSize: HEADER_FONT_SIZE, color: C.TEXT, iconSize: HEADER_CHIP_LAYOUT.iconSize, iconColor: MARKER_COLORS[marker]
        });
        this.headerTopChips = [headerChip('target'), headerChip('start')];
        this.headerCurrentChip = headerChip('current');
        this.headerTopChips.forEach((chip) => parts.push(chip.icon.container, chip.text));
        parts.push(this.headerCurrentChip.icon.container, this.headerCurrentChip.text);

        parts.push(this.add.rectangle(CENTER_X, layout.tableTop + layout.panelHeight / 2, PANEL_WIDTH, layout.panelHeight, C.PANEL));

        for (let index = 0; index < DEMO_TURNS; index += 1) {
            const y = layout.rowCenters[index];
            parts.push(this.add.rectangle(CENTER_X, y, BAND_WIDTH, BAND_HEIGHT, index % 2 === 0 ? C.PANEL_ALT : C.PANEL));

            const buttons = buttonCenters.map((x) => {
                const box = this.add.rectangle(x, y, buttonWidth, buttonHeight, C.UNSELECTED);
                const label = this.add.text(x, y, '', { fontFamily: FONT, fontSize: '25px', color: '#f8fafc' }).setOrigin(0.5);
                parts.push(box, label);

                return { box, label };
            });
            const value = this.add.text(valueX, y, '', { fontFamily: FONT, fontSize: '28px', color: C.TEXT }).setOrigin(0, 0.5);
            parts.push(value);
            this.rows.push({ value, buttons });
        }

        this.statusText = this.add.text(CENTER_X, layout.statusY, '', {
            fontFamily: FONT, fontSize: '22px', color: C.WIN
        }).setOrigin(0.5);
        parts.push(this.statusText);

        this.block = this.add.container(0, 0, parts);
    }

    private renderDemo(): void {
        const runner = this.runner;

        if (runner === null) {
            return;
        }

        const view = describeDemo(runner.state);
        this.headerTopChips[0].text.setText(String(view.target));
        this.headerTopChips[1].text.setText(String(view.initial));
        layoutChipRow(this.headerTopChips, CENTER_X, this.headerTopY, HEADER_FONT_SIZE, HEADER_CHIP_LAYOUT);
        this.headerCurrentChip.text.setText(String(view.current)).setColor(view.currentColor);
        layoutChipRow([this.headerCurrentChip], CENTER_X, this.headerTopY + HEADER_LINE_GAP, HEADER_FONT_SIZE, HEADER_CHIP_LAYOUT);
        this.statusText.setText(view.status).setColor(view.statusColor);

        view.rows.forEach((rowView, index) => {
            const row = this.rows[index];
            row.value.setText(String(rowView.value));

            rowView.buttons.forEach((buttonView, buttonIndex) => {
                const button = row.buttons[buttonIndex];
                button.box.setFillStyle(buttonView.fill);
                button.label.setText(buttonView.label).setColor(buttonView.labelColor);
            });
        });
    }

    private startGame(level: number): void {
        if (this.runner === null || !this.runner.requestStart()) {
            return;
        }

        // Dev only: `?stage=N` picks the first level (shared/dev-stage). Data is always passed, because
        // Phaser keeps a Scene's previous start data when given none.
        const devLevel = import.meta.env.DEV ? stageFromQuery(window.location.search, DEV_MAX_LEVEL) : null;
        this.scene.start('Game', { level: devLevel ?? level });
    }
}
