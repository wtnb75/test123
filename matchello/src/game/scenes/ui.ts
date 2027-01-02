// Drawing helpers shared by the Scenes.
import { GameObjects, Input, Scale, Scene } from 'phaser';
import { computeScreenSize, needsRotate, TITLE, type ScreenSize } from '../logic/layout';
import { BLACK, Color, WHITE } from '../logic/rules';
import { CPU_LEVELS, TWO_PLAYERS, type BoardSize, type OpponentChoice } from '../params';

export const BG_COLOR = 0x1b1f2a;
export const ACCENT = 0xffc933;
export const STONE_COLORS: Record<Color, number> = { [BLACK]: 0x111111, [WHITE]: 0xf4f4f4 };
export const BLACK_RIM = 0x888888;

export function applyScreenSize(scene: Scene): ScreenSize {
    const size = computeScreenSize(scene.scale.parentSize.width, scene.scale.parentSize.height);
    scene.scale.setGameSize(size.width, size.height);
    return size;
}

export const addLabel = (
    scene: Scene,
    x: number,
    y: number,
    text: string,
    size: number,
    color = '#ffffff',
): GameObjects.Text =>
    scene.add.text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${size}px`, fontStyle: 'bold', color })
        .setOrigin(0.5);

export const addStone = (scene: Scene, x: number, y: number, radius: number, color: Color): GameObjects.Arc =>
    scene.add.circle(x, y, radius, STONE_COLORS[color]).setStrokeStyle(color === BLACK ? 2 : 0, BLACK_RIM);

/** Two opposite arrow heads around (x, y), horizontal or vertical. */
export function drawArrows(g: GameObjects.Graphics, x: number, y: number, reach: number, vertical: boolean) {
    const ux = vertical ? 0 : 1;
    const uy = vertical ? 1 : 0;
    const base = reach * 0.2;
    const half = reach * 0.55;
    for (const s of [1, -1]) {
        g.fillTriangle(
            x + s * ux * reach, y + s * uy * reach,
            x + s * ux * base + uy * half, y + s * uy * base + ux * half,
            x + s * ux * base - uy * half, y + s * uy * base - ux * half,
        );
    }
}

/** Two curved arrows round (x, y): over the top to the right, under the bottom to the left. */
export function drawSwapArrows(g: GameObjects.Graphics, x: number, y: number, radius: number) {
    g.lineStyle(6, ACCENT, 1).fillStyle(ACCENT, 1);
    for (const turn of [0, Math.PI]) {
        const from = Math.PI * 1.15 + turn;
        const to = Math.PI * 1.75 + turn;
        g.beginPath();
        g.arc(x, y, radius, from, to);
        g.strokePath();
        // The head continues along the tangent at the end of the arc.
        const px = x + Math.cos(to) * radius;
        const py = y + Math.sin(to) * radius;
        const tx = -Math.sin(to);
        const ty = Math.cos(to);
        g.fillTriangle(px + tx * 12, py + ty * 12, px - ty * 8, py + tx * 8, px + ty * 8, py - tx * 8);
    }
}

/** A head and shoulders in a `size` square centred on (x, y): a person. */
export function drawPerson(g: GameObjects.Graphics, x: number, y: number, size: number, color = 0xffffff) {
    const u = size / 32;
    g.fillStyle(color, 1).fillCircle(x, y - 8 * u, 7 * u);
    g.fillRoundedRect(x - 13 * u, y + 2 * u, 26 * u, 14 * u, { tl: 10 * u, tr: 10 * u, bl: 0, br: 0 });
}

/** A chip with pins in a `size` square centred on (x, y): the CPU. */
export function drawChip(g: GameObjects.Graphics, x: number, y: number, size: number) {
    const u = size / 32;
    g.lineStyle(3 * u, 0xffffff, 1);
    for (const offset of [-6 * u, 0, 6 * u]) {
        g.lineBetween(x + offset, y - 16 * u, x + offset, y + 16 * u);
        g.lineBetween(x - 16 * u, y + offset, x + 16 * u, y + offset);
    }
    g.fillStyle(0xffffff, 1).fillRoundedRect(x - 11 * u, y - 11 * u, 22 * u, 22 * u, 4 * u);
    g.fillStyle(BG_COLOR, 1).fillRect(x - 5 * u, y - 5 * u, 10 * u, 10 * u);
}

/** A button that acts when a pointer pressed on it is released over it. */
export function addButton(
    scene: Scene,
    x: number,
    y: number,
    size: { width: number; height: number; font: number },
    label: string,
    onPress: () => void,
): GameObjects.GameObject[] {
    const box = scene.add.rectangle(x, y, size.width, size.height, ACCENT).setInteractive({ useHandCursor: true });
    const text = addLabel(scene, x, y, label, size.font, '#111111');
    let downId: number | null = null;
    box.on('pointerdown', (p: Input.Pointer) => {
        downId = p.button === 0 ? p.id : null;
    });
    box.on('pointerup', (p: Input.Pointer) => {
        const pressed = downId === p.id;
        downId = null;
        if (pressed && !p.wasCanceled) onPress();
    });
    box.on('pointerout', () => {
        downId = null;
    });
    return [box, text];
}

const OPTION_LOOK = {
    selected: { fill: 0x413c20, border: ACCENT, borderWidth: 5, ink: '#ffffff', grid: 0xffffff },
    idle: { fill: 0x252b38, border: 0x6b7280, borderWidth: 2, ink: '#9aa3b2', grid: 0x9aa3b2 },
} as const;

/** A press that acts on release over the same zone, with the primary button only. */
function addPressZone(
    scene: Scene,
    x: number,
    y: number,
    width: number,
    height: number,
    onPress: () => void,
): GameObjects.Zone {
    const zone = scene.add.zone(x, y, width, height).setInteractive({ useHandCursor: true });
    let downId: number | null = null;
    zone.on('pointerdown', (p: Input.Pointer) => {
        downId = p.button === 0 ? p.id : null;
    });
    zone.on('pointerup', (p: Input.Pointer) => {
        const pressed = downId === p.id;
        downId = null;
        if (pressed && !p.wasCanceled) onPress();
    });
    zone.on('pointerout', () => {
        downId = null;
    });
    return zone;
}

export interface SizeOption {
    readonly size: BoardSize;
    setSelected(selected: boolean): void;
}

/**
 * A square 4 / 6 / 8 choice: a small N×N board picture above the digit N.
 * The chosen one is shown by its thick accent border, lit ground and white picture.
 */
export function addSizeOption(
    scene: Scene,
    x: number,
    y: number,
    size: BoardSize,
    onPress: () => void,
): SizeOption {
    const { size: side, font, board } = TITLE.sizeButton;
    const g = scene.add.graphics();
    const digit = addLabel(scene, x, y + 20, String(size), font, OPTION_LOOK.idle.ink);
    addPressZone(scene, x, y, side, side, onPress);

    const draw = (selected: boolean) => {
        const look = selected ? OPTION_LOOK.selected : OPTION_LOOK.idle;
        const half = side / 2;
        g.clear()
            .fillStyle(look.fill, 1)
            .fillRoundedRect(x - half, y - half, side, side, 12)
            .lineStyle(look.borderWidth, look.border, 1)
            .strokeRoundedRect(x - half, y - half, side, side, 12);
        const cell = board / size;
        const left = x - board / 2;
        const top = y - 12 - board / 2;
        g.fillStyle(look.grid, 0.18).fillRect(left, top, board, board);
        g.lineStyle(1, look.grid, 1);
        for (let i = 0; i <= size; i++) {
            const offset = i * cell;
            g.lineBetween(left + offset, top, left + offset, top + board);
            g.lineBetween(left, top + offset, left + board, top + offset);
        }
    };
    draw(false);
    return {
        size,
        setSelected(selected: boolean) {
            draw(selected);
            digit.setColor(selected ? OPTION_LOOK.selected.ink : OPTION_LOOK.idle.ink);
        },
    };
}

export interface OpponentOption {
    readonly choice: OpponentChoice;
    setSelected(selected: boolean): void;
}

/**
 * A square opponent choice: 1, 2 or 3 rising bars for the CPU strengths, or two people.
 * The chosen one is shown like the chosen board size, by its accent border and lit ground.
 */
export function addOpponentOption(
    scene: Scene,
    x: number,
    y: number,
    choice: OpponentChoice,
    onPress: () => void,
): OpponentOption {
    const { size: side } = TITLE.levelButton;
    const g = scene.add.graphics();
    addPressZone(scene, x, y, side, side, onPress);
    const bars = choice === TWO_PLAYERS ? 0 : CPU_LEVELS.indexOf(choice) + 1;
    const barWidth = 9;
    const barGap = 6;
    const barHeights = [14, 22, 30];
    const bottom = y + barHeights[barHeights.length - 1] / 2;
    const totalWidth = bars * barWidth + Math.max(0, bars - 1) * barGap;

    const draw = (selected: boolean) => {
        const look = selected ? OPTION_LOOK.selected : OPTION_LOOK.idle;
        const half = side / 2;
        g.clear()
            .fillStyle(look.fill, 1)
            .fillRoundedRect(x - half, y - half, side, side, 12)
            .lineStyle(look.borderWidth, look.border, 1)
            .strokeRoundedRect(x - half, y - half, side, side, 12);
        if (choice === TWO_PLAYERS) {
            drawPerson(g, x - 9, y, 20, look.grid);
            drawPerson(g, x + 9, y, 20, look.grid);
            return;
        }
        const left = x - totalWidth / 2;
        g.fillStyle(look.grid, 1);
        for (let i = 0; i < bars; i++) {
            const height = barHeights[i];
            g.fillRoundedRect(left + i * (barWidth + barGap), bottom - height, barWidth, height, 2);
        }
    };
    draw(false);
    return {
        choice,
        setSelected(selected: boolean) {
            draw(selected);
        },
    };
}

/** A pointing hand with the fingertip at (0, 0), hanging down to the lower right. */
export function addFinger(scene: Scene, x: number, y: number): GameObjects.Graphics {
    const g = scene.add.graphics({ x, y });
    const parts: [number, number, number, number, number][] = [
        [-6, 0, 12, 34, 6], // index finger
        [5, 20, 10, 20, 5],
        [14, 23, 10, 20, 5],
        [-16, 28, 16, 11, 5], // thumb
        [-6, 30, 30, 24, 9], // palm
    ];
    // Outline first, then the fill over it, so that the parts merge into one shape.
    for (const [grow, color] of [[3, 0x111111], [0, 0xffffff]] as const) {
        g.fillStyle(color, 1);
        for (const [px, py, w, h, r] of parts) {
            g.fillRoundedRect(px - grow, py - grow, w + grow * 2, h + grow * 2, r + grow);
        }
    }
    return g.setAngle(-20);
}

/** A phone with a turning arrow: "hold the device upright". */
function drawRotateIcon(g: GameObjects.Graphics, x: number, y: number) {
    g.lineStyle(10, 0xffffff, 1);
    g.strokeRoundedRect(x - 60, y - 110, 120, 220, 18);
    g.lineBetween(x - 15, y + 88, x + 15, y + 88);
    g.lineStyle(10, ACCENT, 1);
    g.beginPath();
    g.arc(x, y, 150, Math.PI * 1.15, Math.PI * 1.45);
    g.strokePath();
    const tip = Math.PI * 1.45;
    const tx = x + Math.cos(tip) * 150;
    const ty = y + Math.sin(tip) * 150;
    g.fillStyle(ACCENT, 1).fillTriangle(tx - 6, ty - 26, tx - 2, ty + 24, tx + 34, ty + 2);
}

export interface Overlay {
    readonly visible: boolean;
}

/**
 * Covers the Scene while the viewport is a small landscape one, and swallows pointer input.
 * `onResize` runs after every check with the viewport size.
 */
export function addRotateOverlay(
    scene: Scene,
    size: ScreenSize,
    onResize: (width: number, height: number) => void = () => undefined,
): Overlay {
    const cover = scene.add.rectangle(size.width / 2, size.height / 2, size.width, size.height, BG_COLOR)
        .setDepth(100)
        .setInteractive();
    const icon = scene.add.graphics().setDepth(101);
    drawRotateIcon(icon, size.width / 2, size.height / 2);
    const state = { visible: false };
    const update = () => {
        const { width, height } = scene.scale.parentSize;
        state.visible = needsRotate(width, height);
        cover.setVisible(state.visible);
        icon.setVisible(state.visible);
        onResize(width, height);
    };
    update();
    scene.scale.on(Scale.Events.RESIZE, update);
    scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, update));
    return state;
}
