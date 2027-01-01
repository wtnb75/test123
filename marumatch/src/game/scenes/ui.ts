import { type GameObjects, type Input, type Scene } from 'phaser';
import { computeScreenSize, type ScreenSize } from '../logic/layout';
import { CPU_LEVELS, type CpuLevel } from '../logic/cpuLevel';
import { CPU, type Owner, PLAYER } from '../logic/rules';
import { isPrimaryButton } from '../logic/interaction';
import { TWO_PLAYER, type TitleChoice } from '../logic/titleChoice';
import {
    BAN_RADIUS, TITLE_OPTION_HEIGHT, TITLE_OPTION_MARK_RADIUS, TITLE_OPTION_PIP_GAP, TITLE_OPTION_PIP_SIZE, TITLE_OPTION_WIDTH,
    FINGER_SIZE, BUTTON_HEIGHT, BUTTON_WIDTH, MARK_LINE_RATIO,
} from '../params';

export const BG_COLOR = 0x0f172a;
export const UI_FONT = 'sans-serif';
export const COLOR: Record<Owner, number> = { [PLAYER]: 0x38bdf8, [CPU]: 0xfb7185 };
export const ACCENT = 0xfacc15;
export const ACCENT_TEXT = '#facc15';
export const TILE_COLOR = 0x1e293b;

/** Logical size for the parent element; switches the canvas to it. */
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
    color = '#f8fafc',
): GameObjects.Text =>
    scene.add.text(x, y, text, { fontFamily: UI_FONT, fontSize: `${size}px`, fontStyle: 'bold', color })
        .setOrigin(0.5);

/** A circle or a cross centered on (x, y). */
export function addMark(scene: Scene, x: number, y: number, owner: Owner, radius: number): GameObjects.Graphics {
    const g = scene.add.graphics({ x, y });
    g.lineStyle(radius * MARK_LINE_RATIO, COLOR[owner], 1);
    if (owner === PLAYER) {
        g.strokeCircle(0, 0, radius);
    } else {
        const d = radius * 0.85;
        g.lineBetween(-d, -d, d, d);
        g.lineBetween(-d, d, d, -d);
    }
    return g;
}

/** The first side's mark of the start reveal, on the empty background: a circle is filled as a ring, without a seam. */
export function addRevealMark(scene: Scene, x: number, y: number, owner: Owner, radius: number): GameObjects.Graphics {
    if (owner === CPU) return addMark(scene, x, y, owner, radius);
    const g = scene.add.graphics({ x, y });
    const half = (radius * MARK_LINE_RATIO) / 2;
    g.fillStyle(COLOR[PLAYER], 1).fillCircle(0, 0, radius + half);
    g.fillStyle(BG_COLOR, 1).fillCircle(0, 0, radius - half);
    return g;
}

/** A button that acts when a pointer pressed on it is released over it. */
export function addButton(
    scene: Scene,
    x: number,
    y: number,
    label: string,
    onPress: () => void,
    accepting: () => boolean = () => true,
): GameObjects.GameObject[] {
    const box = scene.add.rectangle(x, y, BUTTON_WIDTH, BUTTON_HEIGHT, ACCENT)
        .setInteractive({ useHandCursor: true });
    const text = addLabel(scene, x, y, label, 44, '#020617');
    let downId: number | null = null;
    box.on('pointerdown', (p: Input.Pointer) => {
        if (accepting() && isPrimaryButton(p)) downId = p.id;
    });
    box.on('pointerup', (p: Input.Pointer) => {
        if (!isPrimaryButton(p)) return;
        const pressed = downId === p.id;
        downId = null;
        if (pressed && !p.wasCanceled) onPress();
    });
    box.on('pointerout', () => {
        downId = null;
    });
    return [box, text];
}

const LEVEL_LOOK = {
    selected: { fill: 0x413c20, border: ACCENT, borderWidth: 5, ink: 0xf8fafc },
    idle: { fill: 0x252b38, border: 0x6b7280, borderWidth: 2, ink: 0x9aa3b2 },
} as const;

/** Height of the cross above the option's center and of the pips below it. */
const LEVEL_MARK_DY = -18;
const LEVEL_PIP_DY = 34;
/** The two people of the two-player choice: two heads over two bodies, side by side. */
const PERSON_GAP = 14;
const PERSON_HEAD_DY = -20;
const PERSON_HEAD_RADIUS = 11;
const PERSON_BODY_TOP_DY = -6;
const PERSON_BODY_WIDTH = 32;
const PERSON_BODY_HEIGHT = 34;

export interface TitleOption {
    readonly choice: TitleChoice;
    setSelected(selected: boolean): void;
}

/** The cross and as many pips as the strength (1 weak, 2 normal, 3 strong). */
const drawStrength = (g: GameObjects.Graphics, x: number, y: number, level: CpuLevel, ink: number) => {
    const markY = y + LEVEL_MARK_DY;
    const d = TITLE_OPTION_MARK_RADIUS * 0.85;
    g.lineStyle(TITLE_OPTION_MARK_RADIUS * MARK_LINE_RATIO, ink, 1)
        .lineBetween(x - d, markY - d, x + d, markY + d)
        .lineBetween(x - d, markY + d, x + d, markY - d);
    const pips = CPU_LEVELS.indexOf(level) + 1;
    const pipY = y + LEVEL_PIP_DY;
    const firstX = x - ((pips - 1) * TITLE_OPTION_PIP_GAP) / 2;
    g.fillStyle(ink, 1);
    for (let i = 0; i < pips; i++) g.fillCircle(firstX + i * TITLE_OPTION_PIP_GAP, pipY, TITLE_OPTION_PIP_SIZE / 2);
};

/** Two people, the picture of the two-player choice. */
const drawTwoPeople = (g: GameObjects.Graphics, x: number, y: number, ink: number) => {
    g.fillStyle(ink, 1);
    for (const dx of [-PERSON_GAP, PERSON_GAP]) {
        g.fillCircle(x + dx, y + PERSON_HEAD_DY, PERSON_HEAD_RADIUS);
        g.fillRoundedRect(x + dx - PERSON_BODY_WIDTH / 2, y + PERSON_BODY_TOP_DY, PERSON_BODY_WIDTH, PERSON_BODY_HEIGHT,
            PERSON_BODY_WIDTH / 2);
    }
};

/**
 * One Title choice: a CPU strength (cross and pips) or the two-player mode (two people).
 * The chosen one is shown by its thick accent border and lit ground.
 */
export function addTitleOption(
    scene: Scene,
    x: number,
    y: number,
    choice: TitleChoice,
    onPress: () => void,
): TitleOption {
    const g = scene.add.graphics();
    const zone = scene.add.zone(x, y, TITLE_OPTION_WIDTH, TITLE_OPTION_HEIGHT).setInteractive({ useHandCursor: true });
    let downId: number | null = null;
    zone.on('pointerdown', (p: Input.Pointer) => {
        if (isPrimaryButton(p)) downId = p.id;
    });
    zone.on('pointerup', (p: Input.Pointer) => {
        if (!isPrimaryButton(p)) return;
        const pressed = downId === p.id;
        downId = null;
        if (pressed && !p.wasCanceled) onPress();
    });
    zone.on('pointerout', () => {
        downId = null;
    });

    const draw = (selected: boolean) => {
        const look = selected ? LEVEL_LOOK.selected : LEVEL_LOOK.idle;
        const halfWidth = TITLE_OPTION_WIDTH / 2;
        const halfHeight = TITLE_OPTION_HEIGHT / 2;
        g.clear()
            .fillStyle(look.fill, 1)
            .fillRoundedRect(x - halfWidth, y - halfHeight, TITLE_OPTION_WIDTH, TITLE_OPTION_HEIGHT, 14)
            .lineStyle(look.borderWidth, look.border, 1)
            .strokeRoundedRect(x - halfWidth, y - halfHeight, TITLE_OPTION_WIDTH, TITLE_OPTION_HEIGHT, 14);
        if (choice === TWO_PLAYER) drawTwoPeople(g, x, y, look.ink);
        else drawStrength(g, x, y, choice, look.ink);
    };
    draw(false);
    return { choice, setSelected: draw };
}

/** A pointing hand with the fingertip at (0, 0), hanging down to the lower right. */
export function addFinger(scene: Scene, x: number, y: number): GameObjects.Graphics {
    const unit = FINGER_SIZE / 110;
    const g = scene.add.graphics({ x, y });
    const parts: [number, number, number, number, number][] = [
        [-12, 0, 24, 66, 12], // index finger
        [10, 40, 20, 40, 10],
        [28, 46, 20, 40, 10],
        [-30, 54, 30, 22, 11], // thumb
        [-12, 58, 60, 50, 18], // palm
    ];
    // Outline first, then the fill over it, so that the parts merge into one shape.
    for (const [grow, color] of [[4, 0x020617], [0, 0xffffff]] as const) {
        g.fillStyle(color, 1);
        for (const [px, py, w, h, r] of parts) {
            g.fillRoundedRect((px - grow) * unit, (py - grow) * unit, (w + grow * 2) * unit, (h + grow * 2) * unit,
                (r + grow) * unit);
        }
    }
    return g.setAngle(-25);
}

/** "No swapping back": a circle with a slash. */
export function addBanMark(scene: Scene, x: number, y: number): GameObjects.Graphics {
    const g = scene.add.graphics({ x, y });
    const reach = BAN_RADIUS * Math.SQRT1_2;
    g.fillStyle(0x020617, 0.9).fillCircle(0, 0, BAN_RADIUS);
    g.lineStyle(6, 0xe2e8f0, 1).strokeCircle(0, 0, BAN_RADIUS).lineBetween(-reach, reach, reach, -reach);
    return g;
}
