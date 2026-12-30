// Scene-side pictograms and chip layout for the wordless screen (AGENTS.md 4.7). Shapes are drawn with Phaser
// Graphics so they stay crisp at every scale; the geometry and the texts come from ../wordless.ts.
import type { GameObjects, Scene } from 'phaser';
import { FONT } from '../palette';
import { layoutChips, layoutRightChip, type ChipLayoutOptions, type Marker } from '../wordless';

export type IconKind = Marker | 'play' | 'pointer';

export interface Icon {
    container: GameObjects.Container;
    setColor(color: number): void;
}

function paintIcon(g: GameObjects.Graphics, kind: IconKind, size: number, color: number): void {
    const s = size;
    switch (kind) {
        case 'target':
            g.lineStyle(s * 0.1, color, 1);
            g.strokeCircle(0, 0, s * 0.4);
            g.strokeCircle(0, 0, s * 0.22);
            g.fillStyle(color, 1);
            g.fillCircle(0, 0, s * 0.09);
            break;
        case 'start':
            g.lineStyle(s * 0.1, color, 1);
            g.lineBetween(-s * 0.24, -s * 0.42, -s * 0.24, s * 0.42);
            g.fillStyle(color, 1);
            g.fillTriangle(-s * 0.18, -s * 0.4, s * 0.42, -s * 0.2, -s * 0.18, 0);
            break;
        case 'current':
            g.fillStyle(color, 1);
            g.fillCircle(0, -s * 0.12, s * 0.28);
            g.fillTriangle(-s * 0.2, s * 0.02, s * 0.2, s * 0.02, 0, s * 0.44);
            break;
        case 'time':
            g.lineStyle(s * 0.1, color, 1);
            g.strokeCircle(0, 0, s * 0.4);
            g.lineBetween(0, 0, 0, -s * 0.26);
            g.lineBetween(0, 0, s * 0.2, s * 0.08);
            break;
        case 'hint':
            g.fillStyle(color, 1);
            g.fillCircle(0, -s * 0.12, s * 0.27);
            g.fillRoundedRect(-s * 0.13, s * 0.1, s * 0.26, s * 0.2, s * 0.06);
            g.fillRect(-s * 0.09, s * 0.34, s * 0.18, s * 0.07);
            break;
        case 'play':
            g.fillStyle(color, 1);
            g.fillTriangle(-s * 0.28, -s * 0.38, -s * 0.28, s * 0.38, s * 0.4, 0);
            break;
        case 'pointer':
            g.fillStyle(color, 1);
            g.fillTriangle(-s * 0.38, -s * 0.4, s * 0.38, -s * 0.4, 0, s * 0.42);
            break;
    }
}

/** A pictogram drawn around (0, 0); move `container` to place it. */
export function drawIcon(scene: Scene, kind: IconKind, size: number, color: number): Icon {
    const container = scene.add.container(0, 0);
    const graphics = scene.add.graphics();
    container.add(graphics);
    const paint = (next: number): void => {
        graphics.clear();
        paintIcon(graphics, kind, size, next);
    };
    paint(color);
    return { container, setColor: paint };
}

/** The resume badge of the pause veil: a ring around a play triangle. */
export function drawResumeBadge(scene: Scene, size: number, color: number): GameObjects.Container {
    const container = scene.add.container(0, 0);
    const graphics = scene.add.graphics();
    graphics.lineStyle(Math.max(2, size * 0.07), color, 1);
    graphics.strokeCircle(0, 0, size / 2);
    graphics.fillStyle(color, 1);
    const t = size * 0.42;
    graphics.fillTriangle(-t * 0.5, -t * 0.62, -t * 0.5, t * 0.62, t * 0.72, 0);
    container.add(graphics);
    return container;
}

/** One marker icon with its number. */
export interface Chip {
    marker: Marker;
    icon: Icon;
    text: GameObjects.Text;
}

export interface ChipStyle {
    fontSize: number;
    color: string;
    iconSize: number;
    iconColor: number;
}

export function createChip(scene: Scene, marker: Marker, style: ChipStyle): Chip {
    const icon = drawIcon(scene, marker, style.iconSize, style.iconColor);
    const text = scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${style.fontSize}px`,
        color: style.color,
    }).setOrigin(0, 0);
    return { marker, icon, text };
}

function placeChip(chip: Chip, iconCenterX: number, textX: number, textTopY: number, fontSize: number, scale: number): void {
    chip.text.setScale(scale).setPosition(textX, textTopY);
    chip.icon.container.setScale(scale).setPosition(iconCenterX, textTopY + fontSize * scale * 0.55);
}

/** Lays out chips in a centred row, placing each icon left of its number. */
export function layoutChipRow(
    chips: Chip[],
    centerX: number,
    textTopY: number,
    fontSize: number,
    options: Partial<ChipLayoutOptions> = {},
): void {
    const measures = chips.map((chip) => ({ marker: chip.marker, text: chip.text.text, textWidth: chip.text.width }));
    const { placements, scale } = layoutChips(measures, centerX, options);
    chips.forEach((chip, index) => {
        const placement = placements[index];
        placeChip(chip, placement.iconCenterX, placement.textX, textTopY, fontSize, scale);
    });
}

/** Lays out one chip right-aligned: the number ends at rightX and its icon sits to the left. */
export function placeRightChip(
    chip: Chip,
    rightX: number,
    textTopY: number,
    fontSize: number,
    options: Partial<ChipLayoutOptions> = {},
): void {
    const layout = layoutRightChip(chip.text.width, rightX, options);
    placeChip(chip, layout.iconCenterX, layout.textX, textTopY, fontSize, layout.scale);
}
