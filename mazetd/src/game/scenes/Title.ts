import { GameObjects, Input, Scene } from 'phaser';
import { showGameListLink } from 'game-list-link';
import { BG_COLOR, CANVAS_W, GRID_COLS, GRID_ROWS, WAVE_MAX } from '../logic/config';
import { MAPS, mapById, type MapDef, type MapId } from '../logic/maps';
import { MAP_CARDS, TITLE_START, titleActionAt } from '../logic/menu';
import { BOARD_COLOR, TERRAIN_LOOK, UI_COLOR } from './palette';
import { RotateGuard } from './rotateGuard';
import { stageFromQuery } from 'dev-stage';

const FONT = 'sans-serif';
const NAME_Y = 150;
const SUB_Y = 225;
const HEADING_Y = 310;
// Map thumbnail inside a card: one board cell is THUMB_CELL px.
const THUMB_CELL = 14;
const THUMB_TOP = 14;
const LABEL_OFFSET = 212;
const SELECTED_BORDER = 6;
const SELECTED_COLOR = 0xffe082;

export class Title extends Scene {
    private selected: MapId = MAPS[0].id;
    private started = false;
    private cardGfx!: GameObjects.Graphics;
    private cardLabels: GameObjects.Text[] = [];
    private guard!: RotateGuard;

    constructor() {
        super('Title');
    }

    create(data: { mapId?: string }) {
        showGameListLink(this);
        this.selected = mapById(data?.mapId).id;
        this.started = false;
        this.cameras.main.setBackgroundColor(BG_COLOR);

        const cx = CANVAS_W / 2;
        this.addLabel(cx, NAME_Y, 'Maze TD', 72, '#ffffff');
        this.addLabel(cx, SUB_Y, '迷路を作って守るタワーディフェンス', 26, '#b0bec5');
        this.addLabel(cx, HEADING_Y, 'マップを選ぶ', 28, '#ffe082');

        this.cardGfx = this.add.graphics();
        this.cardLabels = MAP_CARDS.map((card) => this.addLabel(card.x + card.w / 2, card.y + LABEL_OFFSET, '', 28, '#ffffff'));
        this.drawCards();

        this.add
            .graphics()
            .fillStyle(BOARD_COLOR.buttonSelected)
            .fillRoundedRect(TITLE_START.x, TITLE_START.y, TITLE_START.w, TITLE_START.h, 12)
            .lineStyle(3, UI_COLOR.buttonSelectedBorder)
            .strokeRoundedRect(TITLE_START.x, TITLE_START.y, TITLE_START.w, TITLE_START.h, 12);
        this.addLabel(cx, TITLE_START.y + TITLE_START.h / 2, 'START', 40, '#ffffff');

        this.guard = new RotateGuard(this);
        this.input.on('pointerdown', this.onPointerDown, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointerDown, this));

        // Dev-only QA hook (not in the production bundle).
        if (import.meta.env.DEV) {
            const selected = () => this.selected;
            const guardActive = () => this.guard.active;
            (window as unknown as { __qa: unknown }).__qa = {
                scene: 'Title',
                demoVisible: false,
                get selectedMap() {
                    return selected();
                },
                get guard() {
                    return guardActive();
                }
            };
        }
    }

    private addLabel(x: number, y: number, text: string, fontSize: number, color: string): GameObjects.Text {
        return this.add.text(x, y, text, { fontFamily: FONT, fontSize, color, fontStyle: 'bold' }).setOrigin(0.5);
    }

    private onPointerDown(pointer: Input.Pointer) {
        if (this.guard.active || this.started) return;
        const action = titleActionAt(pointer.x, pointer.y);
        if (action?.type === 'select') {
            this.selected = action.mapId;
            this.drawCards();
        } else if (action?.type === 'start') {
            this.started = true;
            // Dev only: `?stage=N` picks the first wave (shared/dev-stage).
            const wave = import.meta.env.DEV ? stageFromQuery(window.location.search, WAVE_MAX) : null;
            this.scene.start('Game', { mapId: this.selected, ...(wave === null ? {} : { wave }) });
        }
    }

    /** The selected card has a thick border and a check mark, so it does not rely on colour alone. */
    private drawCards() {
        const g = this.cardGfx;
        g.clear();
        MAPS.forEach((map, i) => {
            const card = MAP_CARDS[i];
            const selected = map.id === this.selected;
            g.fillStyle(BOARD_COLOR.button).fillRoundedRect(card.x, card.y, card.w, card.h, 10);
            g.lineStyle(2, BOARD_COLOR.buttonBorder).strokeRoundedRect(card.x, card.y, card.w, card.h, 10);
            if (selected) {
                g.lineStyle(10, SELECTED_COLOR, 0.22).strokeRoundedRect(card.x, card.y, card.w, card.h, 10);
                g.lineStyle(SELECTED_BORDER, SELECTED_COLOR).strokeRoundedRect(card.x, card.y, card.w, card.h, 10);
            }
            this.drawThumbnail(g, map, card.x + (card.w - GRID_COLS * THUMB_CELL) / 2, card.y + THUMB_TOP);
            this.cardLabels[i].setText(selected ? `✓ ${map.name}` : map.name);
        });
    }

    /** Small board: rocks are round lumps, swamps filled squares with a wave line, S green and G red. */
    private drawThumbnail(g: GameObjects.Graphics, map: MapDef, left: number, top: number) {
        const c = THUMB_CELL;
        g.fillStyle(TERRAIN_LOOK.plain.color).fillRect(left, top, GRID_COLS * c, GRID_ROWS * c);
        g.lineStyle(1, TERRAIN_LOOK.plain.glow, 0.45);
        for (let col = 0; col <= GRID_COLS; col++) g.lineBetween(left + col * c, top, left + col * c, top + GRID_ROWS * c);
        for (let row = 0; row <= GRID_ROWS; row++) g.lineBetween(left, top + row * c, left + GRID_COLS * c, top + row * c);
        for (const [row, col] of map.swamps) {
            const x = left + col * c;
            const y = top + row * c;
            g.fillStyle(BOARD_COLOR.swamp).fillRect(x, y, c, c);
            g.lineStyle(1, BOARD_COLOR.swampWave).lineBetween(x + 2, y + c * 0.6, x + c / 2, y + c * 0.35);
            g.lineBetween(x + c / 2, y + c * 0.35, x + c - 2, y + c * 0.6);
        }
        for (const [row, col] of map.rocks) {
            const x = left + col * c + c / 2;
            const y = top + row * c + c / 2;
            g.fillStyle(BOARD_COLOR.rock).fillCircle(x, y, c * 0.42);
            g.lineStyle(1, BOARD_COLOR.rockEdge).strokeCircle(x, y, c * 0.42);
        }
        g.fillStyle(BOARD_COLOR.start).fillRect(left + map.start.col * c, top + map.start.row * c, c, c);
        g.fillStyle(BOARD_COLOR.goal).fillRect(left + map.goal.col * c, top + map.goal.row * c, c, c);
    }
}
