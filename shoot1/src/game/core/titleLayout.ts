import { GAME_HEIGHT, GAME_WIDTH } from './constants';

// The Title's logical layout and its FIT-scaled sizes (docs/spec/title-demo.md "Title のレイアウト").

export const DEMO_RUN_SECONDS = 30;
export const DEMO_FADE = 0.5;

export const TITLE_VEIL_ALPHA = 0.45;
export const TITLE_NAME_Y = 150;
export const TITLE_NAME_FONT_PX = 64;
export const TITLE_START_Y = 432;
export const TITLE_START_W = 240;
export const TITLE_START_H = 72;
export const TITLE_START_FONT_PX = 34;
export const TITLE_START_PULSE_SCALE = 1.04;
export const TITLE_START_PULSE_PERIOD_SEC = 1.2;
export const TITLE_HINT_Y = 570;
export const TITLE_HINT_FONT_PX = 16;
export const TITLE_HINT_KEY_CENTER_X = 120;
export const TITLE_HINT_TOUCH_CENTER_X = 350;
export const TITLE_KEY_SIZE = 24;
export const TITLE_KEY_GAP = 4;
export const TITLE_KEY_SPACE_GAP = 10;
export const TITLE_SPACE_W = 76;
export const TITLE_STICK_RADIUS = 24;
export const TITLE_TOUCH_GAP = 12;
export const TITLE_BOMB_RADIUS = 24;
export const TITLE_MINE_MARK_RADIUS = 4;
export const TITLE_BOMB_MARK_RADIUS = 3;
export const TITLE_MINE_Y = 616;
export const TITLE_MINE_FONT_PX = 16;
export const TITLE_PANEL_ALPHA = 0.65;
export const TITLE_PANEL_RADIUS = 10;
export const TITLE_PANEL_PADDING = 8;

export type Rect = { left: number; top: number; right: number; bottom: number };
export type TitleControls = 'keyboard' | 'touch';

/** Which control group the Title draws for this device (touch input present -> touch controls). */
export function titleControlsFor(isTouch: boolean): TitleControls {
    return isTouch ? 'touch' : 'keyboard';
}

const KEY_PITCH = TITLE_KEY_SIZE + TITLE_KEY_GAP;
const CLUSTER_W = TITLE_KEY_SIZE * 3 + TITLE_KEY_GAP * 2;
const CLUSTER_H = TITLE_KEY_SIZE * 2 + TITLE_KEY_GAP;
const KEYBOARD_W = CLUSTER_W + TITLE_KEY_SPACE_GAP + TITLE_SPACE_W;
const KEYBOARD_LEFT = TITLE_HINT_KEY_CENTER_X - KEYBOARD_W / 2;
const KEYBOARD_RIGHT = KEYBOARD_LEFT + KEYBOARD_W;
const KEYBOARD_TOP = TITLE_HINT_Y - CLUSTER_H / 2;
const KEYBOARD_BOTTOM = KEYBOARD_TOP + CLUSTER_H;
const KEY_COL_X = (i: number) => KEYBOARD_LEFT + TITLE_KEY_SIZE / 2 + i * KEY_PITCH;
const KEY_ROW_Y = (i: number) => KEYBOARD_TOP + TITLE_KEY_SIZE / 2 + i * KEY_PITCH;
const SPACE_CENTER_X = KEYBOARD_LEFT + CLUSTER_W + TITLE_KEY_SPACE_GAP + TITLE_SPACE_W / 2;

/** The W/A/S/D keycaps (W on the top row above S; A, S, D on the bottom row). */
export const TITLE_KEYCAPS = [
    { label: 'W', x: KEY_COL_X(1), y: KEY_ROW_Y(0) },
    { label: 'A', x: KEY_COL_X(0), y: KEY_ROW_Y(1) },
    { label: 'S', x: KEY_COL_X(1), y: KEY_ROW_Y(1) },
    { label: 'D', x: KEY_COL_X(2), y: KEY_ROW_Y(1) }
] as const;

/** The wide SPACE key and its label position. */
export const TITLE_SPACE_KEY = {
    x: SPACE_CENTER_X,
    y: TITLE_HINT_Y,
    width: TITLE_SPACE_W,
    height: TITLE_KEY_SIZE,
    labelX: SPACE_CENTER_X + 5
} as const;

const TOUCH_W = TITLE_STICK_RADIUS * 2 + TITLE_TOUCH_GAP + TITLE_BOMB_RADIUS * 2;
const TOUCH_LEFT = TITLE_HINT_TOUCH_CENTER_X - TOUCH_W / 2;
const TOUCH_RIGHT = TOUCH_LEFT + TOUCH_W;
const TOUCH_TOP = TITLE_HINT_Y - TITLE_STICK_RADIUS;
const TOUCH_BOTTOM = TITLE_HINT_Y + TITLE_STICK_RADIUS;

/** The touch stick and BOMB button. */
export const TITLE_STICK = {
    x: TOUCH_LEFT + TITLE_STICK_RADIUS,
    y: TITLE_HINT_Y,
    radius: TITLE_STICK_RADIUS
} as const;
export const TITLE_BOMB = {
    x: TOUCH_LEFT + TITLE_STICK_RADIUS * 2 + TITLE_TOUCH_GAP + TITLE_BOMB_RADIUS,
    y: TITLE_HINT_Y,
    radius: TITLE_BOMB_RADIUS
} as const;
export const TITLE_BOMB_LABEL_Y = TITLE_BOMB.y + 7;

/** The yellow mine pictograms inside the SPACE key and the BOMB button. */
export const TITLE_MINE_MARKS = {
    keyboard: { x: KEYBOARD_LEFT + CLUSTER_W + TITLE_KEY_SPACE_GAP + 8, y: TITLE_HINT_Y, radius: TITLE_MINE_MARK_RADIUS },
    touch: { x: TITLE_BOMB.x, y: TITLE_BOMB.y - 9, radius: TITLE_BOMB_MARK_RADIUS }
} as const;

/** The MINE labels below the two control groups. */
export const TITLE_MINE_LABELS = {
    keyboard: { x: SPACE_CENTER_X, y: TITLE_MINE_Y },
    touch: { x: TITLE_BOMB.x, y: TITLE_MINE_Y }
} as const;

/** Logical bounds of the two control-icon groups (centred on TITLE_HINT_Y). */
export const TITLE_ICON_BOUNDS = {
    keyboard: {
        left: KEYBOARD_LEFT,
        top: KEYBOARD_TOP,
        right: KEYBOARD_RIGHT,
        bottom: KEYBOARD_BOTTOM
    },
    touch: {
        left: TOUCH_LEFT,
        top: TOUCH_TOP,
        right: TOUCH_RIGHT,
        bottom: TOUCH_BOTTOM
    }
} as const satisfies Record<TitleControls, Rect>;

function withPadding(rect: Rect, padding: number): Rect {
    return {
        left: rect.left - padding,
        top: rect.top - padding,
        right: rect.right + padding,
        bottom: rect.bottom + padding
    };
}

const MINE_LABEL_BOTTOM = TITLE_MINE_Y + TITLE_MINE_FONT_PX / 2;
const MINE_LABEL_HALF_WIDTH = (4 * TITLE_MINE_FONT_PX * 0.6) / 2;

const KEYBOARD_CONTENT: Rect = {
    left: Math.min(TITLE_ICON_BOUNDS.keyboard.left, TITLE_MINE_LABELS.keyboard.x - MINE_LABEL_HALF_WIDTH),
    top: TITLE_ICON_BOUNDS.keyboard.top,
    right: Math.max(TITLE_ICON_BOUNDS.keyboard.right, TITLE_MINE_LABELS.keyboard.x + MINE_LABEL_HALF_WIDTH),
    bottom: Math.max(TITLE_ICON_BOUNDS.keyboard.bottom, MINE_LABEL_BOTTOM)
};
const TOUCH_CONTENT: Rect = {
    left: Math.min(TITLE_ICON_BOUNDS.touch.left, TITLE_MINE_LABELS.touch.x - MINE_LABEL_HALF_WIDTH),
    top: TITLE_ICON_BOUNDS.touch.top,
    right: Math.max(TITLE_ICON_BOUNDS.touch.right, TITLE_MINE_LABELS.touch.x + MINE_LABEL_HALF_WIDTH),
    bottom: Math.max(TITLE_ICON_BOUNDS.touch.bottom, MINE_LABEL_BOTTOM)
};

/** The dark rounded panels behind the active control group (content + 8 px padding). */
export const TITLE_PANEL_BOUNDS = {
    keyboard: withPadding(KEYBOARD_CONTENT, TITLE_PANEL_PADDING),
    touch: withPadding(TOUCH_CONTENT, TITLE_PANEL_PADDING)
} as const satisfies Record<TitleControls, Rect>;

export type TitleLayout = {
    scale: number;
    displayWidth: number;
    displayHeight: number;
    nameY: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    hintY: number;
    nameFont: number;
    startFont: number;
    hintFont: number;
    mineKeyboard: { x: number; y: number };
    mineTouch: { x: number; y: number };
    keyboard: Rect;
    touch: Rect;
    keyboardPanel: Rect;
    touchPanel: Rect;
};

function scaledRect(rect: Rect, scale: number): Rect {
    return {
        left: rect.left * scale,
        top: rect.top * scale,
        right: rect.right * scale,
        bottom: rect.bottom * scale
    };
}

export function computeTitleLayout(screenWidth: number, screenHeight: number): TitleLayout {
    const scale = Math.min(screenWidth / GAME_WIDTH, screenHeight / GAME_HEIGHT);
    return {
        scale,
        displayWidth: GAME_WIDTH * scale,
        displayHeight: GAME_HEIGHT * scale,
        nameY: TITLE_NAME_Y * scale,
        startY: TITLE_START_Y * scale,
        startWidth: TITLE_START_W * scale,
        startHeight: TITLE_START_H * scale,
        hintY: TITLE_HINT_Y * scale,
        nameFont: TITLE_NAME_FONT_PX * scale,
        startFont: TITLE_START_FONT_PX * scale,
        hintFont: TITLE_HINT_FONT_PX * scale,
        mineKeyboard: { x: TITLE_MINE_LABELS.keyboard.x * scale, y: TITLE_MINE_LABELS.keyboard.y * scale },
        mineTouch: { x: TITLE_MINE_LABELS.touch.x * scale, y: TITLE_MINE_LABELS.touch.y * scale },
        keyboard: scaledRect(TITLE_ICON_BOUNDS.keyboard, scale),
        touch: scaledRect(TITLE_ICON_BOUNDS.touch, scale),
        keyboardPanel: scaledRect(TITLE_PANEL_BOUNDS.keyboard, scale),
        touchPanel: scaledRect(TITLE_PANEL_BOUNDS.touch, scale)
    };
}
