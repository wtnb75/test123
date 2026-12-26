import * as Phaser from 'phaser';
import {
    GRAVE_ART_FONT,
    GRAVE_CHAR_WIDTH,
    GRAVE_DIM_ALPHA,
    GRAVE_DIM_COLOR,
    GRAVE_DIM_DEPTH,
    GRAVE_PLATE_ALPHA,
    GRAVE_PLATE_COLOR,
    GRAVE_PLATE_DEPTH,
    GRAVE_RECORD_COLOR,
    GRAVE_TEXT_COLOR,
    GRAVE_TEXT_DEPTH,
    gravePanelLayout,
    gravePlateWidth,
    graveRowParts,
    type GraveInfo
} from '../core/gravePanel';

export type GravePanelQa = {
    charWidth: number;
    layout: ReturnType<typeof gravePanelLayout>;
    rowWidth: number;
    rowLength: number;
};

/**
 * Draws the gravestone screen (docs/spec/game-over.md): the dim over the board, the tombstone art and its plate.
 * What it says and the measured character width live here; `core/gravePanel` lays the art out and `Game`
 * decides when the screen opens.
 */
export class GravePanelView
{
    private readonly scene: Phaser.Scene;
    /** What the gravestone panel says (set at the death). */
    private info?: GraveInfo;
    /** The measured width of one character at the base size (0: not measured yet). */
    private charWidth = 0;
    private dim?: Phaser.GameObjects.Rectangle;
    private panel?: { bg: Phaser.GameObjects.Rectangle; rows: Phaser.GameObjects.Text[] };

    constructor (scene: Phaser.Scene)
    {
        this.scene = scene;
    }

    setInfo (info: GraveInfo): void
    {
        this.info = info;
    }

    /** A new floor (or a retry) forgets what the last death's panel said. */
    clearInfo (): void
    {
        this.info = undefined;
    }

    /** Shows the panel over the board: the dim and the plate, laid out on the current screen. */
    show (width: number, height: number, bandHeight: number): void
    {
        this.dim = this.scene.add.rectangle(0, 0, width, height, GRAVE_DIM_COLOR, GRAVE_DIM_ALPHA)
            .setOrigin(0).setScrollFactor(0).setDepth(GRAVE_DIM_DEPTH);
        this.panel = {
            bg: this.scene.add.rectangle(0, 0, 1, 1, GRAVE_PLATE_COLOR, GRAVE_PLATE_ALPHA)
                .setScrollFactor(0).setDepth(GRAVE_PLATE_DEPTH),
            rows: []
        };
        this.layout(width, height, bandHeight);
    }

    /** Sizes the dim to the screen and puts the tombstone art (rows of one monospace font) and its plate where the layout says. */
    layout (width: number, height: number, bandHeight: number): void
    {
        const panel = this.panel;
        const info = this.info;
        if (!panel || !info || !this.dim) {
            return;
        }
        this.dim.setSize(width, height);
        const charWidth = this.charWidthAtBase();
        const layout = gravePanelLayout(width, height, bandHeight, info, charWidth);
        for (const text of panel.rows) {
            text.destroy();
        }
        // A row with "New record!" is two lines of equal length drawn over each other (body colour, accent words),
        // so the walls beside the words keep the body colour. `rows` keeps every Text, the base of row 0 first.
        const drawLine = (text: string, y: number, color: string): Phaser.GameObjects.Text => this.scene.add.text(layout.centerX, y, text, {
            fontFamily: 'monospace',
            fontSize: layout.fontPx,
            color
        }).setOrigin(0.5).setScrollFactor(0).setDepth(GRAVE_TEXT_DEPTH);
        panel.rows = [];
        layout.rows.forEach((row, i) => {
            const parts = graveRowParts(row);
            panel.rows.push(drawLine(parts.base, layout.rowCenterY[i], GRAVE_TEXT_COLOR));
            if (parts.accent !== null) {
                panel.rows.push(drawLine(parts.accent, layout.rowCenterY[i], GRAVE_RECORD_COLOR));
            }
        });
        // The plate is as wide as the art at the size it was drawn: every row has the same number of characters, so one drawn
        // row gives the width of one character (the scaled probe width when it reads 0).
        const first = panel.rows[0];
        const drawn = first && first.text.length > 0 && first.width > 0 ? first.width / first.text.length : (charWidth * layout.fontPx) / GRAVE_ART_FONT;
        panel.bg.setSize(gravePlateWidth(layout.rows, drawn, layout.platePadX), layout.height)
            .setPosition(layout.centerX, layout.top + layout.height / 2);
    }

    hide (): void
    {
        this.dim?.destroy();
        this.dim = undefined;
        this.panel?.bg.destroy();
        for (const text of this.panel?.rows ?? []) {
            text.destroy();
        }
        this.panel = undefined;
    }

    /** The Scene ends: drops the panel objects and what it said. */
    destroy (): void
    {
        this.hide();
        this.clearInfo();
    }

    /** The QA view of the panel (dev only): null while the panel is not shown. */
    qaState (width: number, height: number, bandHeight: number): GravePanelQa | null
    {
        const info = this.info;
        const first = this.panel?.rows[0];
        if (!info || !first) {
            return null;
        }
        return {
            charWidth: this.charWidth,
            layout: gravePanelLayout(width, height, bandHeight, info, this.charWidth),
            rowWidth: first.width,
            rowLength: first.text.length
        };
    }

    /** One character's width (px) of the art's monospace font at the base size, measured once with a probe text (the assumed width, not kept, when it reads 0). */
    private charWidthAtBase (): number
    {
        if (this.charWidth <= 0) {
            const probeLength = 20;
            const probe = this.scene.add.text(0, 0, 'M'.repeat(probeLength), { fontFamily: 'monospace', fontSize: GRAVE_ART_FONT });
            const measured = probe.width / probeLength;
            probe.destroy();
            if (measured <= 0) {
                return GRAVE_CHAR_WIDTH;
            }
            this.charWidth = measured;
        }
        return this.charWidth;
    }
}
