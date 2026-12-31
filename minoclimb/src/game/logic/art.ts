// Wordless pictograms (docs/spec/effects.md, docs/spec/result-screen.md): the danger marker, the lose-reason
// pictures, the result prompts, the back-to-Title button and the Title's difficulty icons. Pure shape lists,
// so the Scenes only draw them.
import { P, WIDTH } from '../params';
import type { Difficulty } from './difficulty';
import type { LoseReason } from './round';

/** The part of Phaser's Graphics the shape drawer needs (a Scene's Graphics fits it). */
export interface ShapeGraphics {
    fillStyle(color: number, alpha?: number): unknown;
    fillRect(x: number, y: number, w: number, h: number): unknown;
    lineStyle(width?: number, color?: number, alpha?: number): unknown;
    strokeRect(x: number, y: number, w: number, h: number): unknown;
    fillCircle(x: number, y: number, radius: number): unknown;
    strokeCircle(x: number, y: number, radius: number): unknown;
    fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): unknown;
    lineBetween(x1: number, y1: number, x2: number, y2: number): unknown;
    fillRoundedRect(x: number, y: number, w: number, h: number, radius: number): unknown;
    strokeRoundedRect(x: number, y: number, w: number, h: number, radius: number): unknown;
}

export type ArtShape =
    | { kind: 'rect'; x: number; y: number; w: number; h: number; color: number; alpha?: number }
    | { kind: 'round'; x: number; y: number; w: number; h: number; radius: number; color: number; alpha?: number }
    | {
        kind: 'roundStroke'; x: number; y: number; w: number; h: number; radius: number; width: number;
        color: number; alpha?: number;
    }
    | { kind: 'circle'; x: number; y: number; r: number; color: number; alpha?: number }
    | { kind: 'ring'; x: number; y: number; r: number; width: number; color: number; alpha?: number }
    | {
        kind: 'triangle'; points: readonly [number, number, number, number, number, number];
        color: number; alpha?: number;
    }
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: number; alpha?: number };

/** A text label drawn with the art (numbers, symbols and common English words only). */
export interface ArtLabel {
    text: string;
    x: number;
    y: number;
    size: number;
    bold?: boolean;
}

export const ART_WHITE = 0xffffff;
const DANGER_BAND = 0x4a2a14;
const DANGER_RED = 0xff4d4d;
const DANGER_ICON = 0xffc53d;
const DARK = 0x10131c;
const KEY_FILL = 0x263238;
/** Fill of the Result's back-to-Title button; also the door colour of its house icon. */
export const TITLE_BUTTON_FILL = 0x3a4a6b;
const MINO_CYAN = 0x00d0d0;
const MINO_YELLOW = 0xf0d000;
const MINO_PURPLE = 0xa000d0;
const TURTLE_SHELL = 0x2f9e4f;
const TURTLE_BODY = 0x8ad896;
const RABBIT_FUR = 0xf2f2f2;
const RABBIT_PINK = 0xf08090;

/** Draws every shape in order onto `g`. */
export function drawShapes(g: ShapeGraphics, shapes: readonly ArtShape[]): void {
    for (const s of shapes) {
        const a = s.alpha ?? 1;
        switch (s.kind) {
            case 'rect':
                g.fillStyle(s.color, a);
                g.fillRect(s.x, s.y, s.w, s.h);
                break;
            case 'round':
                g.fillStyle(s.color, a);
                g.fillRoundedRect(s.x, s.y, s.w, s.h, s.radius);
                break;
            case 'roundStroke':
                g.lineStyle(s.width, s.color, a);
                g.strokeRoundedRect(s.x, s.y, s.w, s.h, s.radius);
                break;
            case 'circle':
                g.fillStyle(s.color, a);
                g.fillCircle(s.x, s.y, s.r);
                break;
            case 'ring':
                g.lineStyle(s.width, s.color, a);
                g.strokeCircle(s.x, s.y, s.r);
                break;
            case 'triangle':
                g.fillStyle(s.color, a);
                g.fillTriangle(...s.points);
                break;
            case 'line':
                g.lineStyle(s.width, s.color, a);
                g.lineBetween(s.x1, s.y1, s.x2, s.y2);
                break;
        }
    }
}

/**
 * The danger zone at the top of the board: the band that marks the lose height, its bright lower boundary
 * line and a warning triangle with an exclamation mark in the middle.
 */
export function boardDangerArt(): ArtShape[] {
    const bottom = P.TOP_OUT_ROW * P.CELL;
    const cx = WIDTH / 2;
    return [
        { kind: 'rect', x: 0, y: 0, w: WIDTH, h: bottom, color: DANGER_BAND },
        {
            kind: 'rect', x: 0, y: bottom - P.DANGER_LINE_THICKNESS, w: WIDTH, h: P.DANGER_LINE_THICKNESS,
            color: DANGER_RED, alpha: 0.95,
        },
        // Below the HUD line (top left) so a wide stage number never overlaps the icon.
        { kind: 'triangle', points: [cx, 28, cx - 18, 58, cx + 18, 58], color: DANGER_ICON, alpha: 0.95 },
        { kind: 'rect', x: cx - 2.5, y: 35, w: 5, h: 12, color: DARK },
        { kind: 'circle', x: cx, y: 52, r: 2.6, color: DARK },
    ];
}

/**
 * The picture of why a round was lost: a mino crushing the player (with a red cross and splat marks), or a
 * stack fixed up into the red danger band. Centred on (cx, cy); both fit in 64 x 52 px.
 */
export function lossReasonArt(reason: LoseReason, cx = WIDTH / 2, cy = P.RESULT_REASON_Y): ArtShape[] {
    if (reason === 'crushed') {
        return [
            { kind: 'rect', x: cx - 16, y: cy - 24, w: 16, h: 16, color: MINO_CYAN },
            { kind: 'rect', x: cx, y: cy - 24, w: 16, h: 16, color: MINO_CYAN },
            { kind: 'line', x1: cx - 5, y1: cy - 6, x2: cx + 5, y2: cy + 4, width: 3, color: DANGER_RED },
            { kind: 'line', x1: cx + 5, y1: cy - 6, x2: cx - 5, y2: cy + 4, width: 3, color: DANGER_RED },
            { kind: 'rect', x: cx - 20, y: cy + 8, w: 40, h: 8, color: ART_WHITE },
            { kind: 'line', x1: cx - 20, y1: cy + 12, x2: cx - 30, y2: cy + 8, width: 3, color: ART_WHITE },
            { kind: 'line', x1: cx + 20, y1: cy + 12, x2: cx + 30, y2: cy + 8, width: 3, color: ART_WHITE },
        ];
    }
    const xs = [cx - 19, cx - 6, cx + 7];
    const ys = [cy + 12, cy - 1, cy - 14];
    const colors = [MINO_CYAN, MINO_YELLOW, MINO_PURPLE];
    const shapes: ArtShape[] = [
        { kind: 'rect', x: cx - 32, y: cy - 24, w: 64, h: 12, color: DANGER_RED, alpha: 0.35 },
        { kind: 'rect', x: cx - 32, y: cy - 13, w: 64, h: 3, color: DANGER_RED },
    ];
    for (let r = 0; r < ys.length; r++) {
        for (let c = 0; c < xs.length; c++) {
            shapes.push({ kind: 'rect', x: xs[c], y: ys[r], w: 12, h: 12, color: colors[c] });
        }
    }
    return shapes;
}

/** What the Result prompt shows after the input lockout: shapes and text labels at logical coordinates. */
export interface PromptArt {
    shapes: ArtShape[];
    labels: ArtLabel[];
}

/** The keycap of a keyboard key: a rounded dark box with a white outline at (x, y) of size w x h. */
function keycap(x: number, y: number, w: number, h: number): ArtShape[] {
    return [
        { kind: 'round', x, y, w, h, radius: 6, color: KEY_FILL },
        { kind: 'roundStroke', x, y, w, h, radius: 6, width: 2, color: ART_WHITE },
    ];
}

/** A tap-anywhere icon (a fingertip dot inside a ring). */
function tapIcon(x: number, y: number): ArtShape[] {
    return [
        { kind: 'ring', x, y, r: 13, width: 2, color: ART_WHITE },
        { kind: 'circle', x, y, r: 5, color: ART_WHITE },
    ];
}

/**
 * The prompt on the Result screen at y = RESULT_PROMPT_Y: after a loss RETRY with a tap icon and the R and
 * SPACE keys; after a clear a tap icon, a right arrow with NEXT and the SPACE key.
 */
export function resultPromptArt(cleared: boolean): PromptArt {
    const y = P.RESULT_PROMPT_Y;
    if (!cleared) {
        return {
            shapes: [
                ...tapIcon(88, y),
                ...keycap(188, y - 14, 28, 28),
                ...keycap(222, y - 14, 68, 28),
            ],
            labels: [
                { text: 'RETRY', x: 146, y, size: 20, bold: true },
                { text: 'R', x: 202, y, size: 16 },
                { text: 'SPACE', x: 256, y, size: 16 },
            ],
        };
    }
    return {
        shapes: [
            ...tapIcon(88, y),
            { kind: 'line', x1: 176, y1: y, x2: 196, y2: y, width: 4, color: ART_WHITE },
            { kind: 'triangle', points: [196, y - 8, 196, y + 8, 208, y], color: ART_WHITE },
            ...keycap(220, y - 14, 68, 28),
        ],
        labels: [
            { text: 'NEXT', x: 142, y, size: 20, bold: true },
            { text: 'SPACE', x: 254, y, size: 16 },
        ],
    };
}

/**
 * The Title's difficulty icon (docs/spec.md "difficulty"): a turtle for slow (left) and a rabbit for normal
 * (right). Centred on (cx, cy), both fit inside the 84 x 84 plate, and neither uses text.
 */
export function difficultyArt(difficulty: Difficulty, cx: number, cy: number): ArtShape[] {
    if (difficulty === 'slow') {
        return [
            // legs, shell with two scutes, head and eye (facing right)
            { kind: 'round', x: cx - 16, y: cy + 8, w: 10, h: 12, radius: 4, color: TURTLE_BODY },
            { kind: 'round', x: cx + 4, y: cy + 8, w: 10, h: 12, radius: 4, color: TURTLE_BODY },
            { kind: 'round', x: cx - 22, y: cy - 12, w: 40, h: 28, radius: 14, color: TURTLE_SHELL },
            { kind: 'circle', x: cx - 8, y: cy + 2, r: 5, color: TURTLE_BODY },
            { kind: 'circle', x: cx + 4, y: cy + 2, r: 5, color: TURTLE_BODY },
            { kind: 'circle', x: cx + 21, y: cy - 2, r: 8, color: TURTLE_BODY },
            { kind: 'circle', x: cx + 24, y: cy - 4, r: 2, color: DARK },
        ];
    }
    return [
        // two long ears (with pink insides), body, head, eye and nose (facing right)
        { kind: 'round', x: cx - 10, y: cy - 30, w: 8, h: 24, radius: 4, color: RABBIT_FUR },
        { kind: 'round', x: cx + 1, y: cy - 32, w: 8, h: 24, radius: 4, color: RABBIT_FUR },
        { kind: 'round', x: cx - 8, y: cy - 27, w: 4, h: 16, radius: 2, color: RABBIT_PINK },
        { kind: 'round', x: cx + 3, y: cy - 29, w: 4, h: 16, radius: 2, color: RABBIT_PINK },
        { kind: 'round', x: cx - 15, y: cy + 8, w: 28, h: 16, radius: 8, color: RABBIT_FUR },
        { kind: 'circle', x: cx - 2, y: cy - 2, r: 13, color: RABBIT_FUR },
        { kind: 'circle', x: cx + 3, y: cy - 4, r: 2, color: DARK },
        { kind: 'circle', x: cx + 10, y: cy + 1, r: 2.5, color: RABBIT_PINK },
    ];
}

/**
 * The art inside the Result's back-to-Title button (docs/spec/result-screen.md): a house icon and a T keycap.
 * The button box itself is drawn by the Scene.
 */
export function titleButtonArt(): PromptArt {
    const hy = P.RESULT_TITLE_Y;
    const hx = P.RESULT_TITLE_X - 30;
    const kx = P.RESULT_TITLE_X + 30;
    return {
        shapes: [
            { kind: 'triangle', points: [hx - 18, hy - 2, hx, hy - 20, hx + 18, hy - 2], color: ART_WHITE },
            { kind: 'rect', x: hx - 12, y: hy - 2, w: 24, h: 18, color: ART_WHITE },
            { kind: 'rect', x: hx - 4, y: hy + 6, w: 8, h: 10, color: TITLE_BUTTON_FILL },
            ...keycap(kx - 16, hy - 15, 32, 30),
        ],
        labels: [{ text: 'T', x: kx, y: hy, size: 18 }],
    };
}
