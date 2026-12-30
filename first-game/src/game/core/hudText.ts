// What the HUD says (docs/spec/hud.md "メッセージの文言"): symbols and a few common words, never a sentence. No Phaser.

import { depthLabel, floorLabel } from './floorLabel';

export type InputKind = 'keys' | 'touch';

/** Largest and smallest status-line font size in px (the main information never goes below 14 px). */
export const STATUS_FONT_MAX = 18;
export const STATUS_FONT_MIN = 14;

/** HUD layout numbers (docs/spec/hud.md パラメータ表): left margin, rows' top and gap, font sizes in px. */
export const HUD_LEFT = 20;
export const HUD_MESSAGE_Y = 8;
export const HUD_GAP = 2;
export const HUD_MESSAGE_FONT = 14;
export const HUD_LEGEND_FONT = 12;
/** Gap between the marks of the legend row (px). */
export const LEGEND_GAP = 12;
/** The band behind the HUD rows (docs/spec/hud.md パラメータ表): padding in px, colour, opacity. */
export const HUD_BAND_PADDING = 6;
export const HUD_BAND_COLOR = 0x0a1f2f;
export const HUD_BAND_ALPHA = 0.7;
/** Draw order: the board's player highlight (5) and "@" (6) < band < HUD texts < GOAL arrow (10). */
export const HUD_BAND_DEPTH = 7;
export const HUD_TEXT_DEPTH = 8;

/** The message-line tokens (docs/spec/hud.md "メッセージの文言"): symbols and common words only, never a sentence. */
export const GOAL_MESSAGE = '▼';
export const DOOR_MESSAGE = '→';
export const ENTER_ROOM_MESSAGE = '@';
export const WALL_MESSAGE = '×';
export const MOVE_MESSAGE = '•';
export const CHORD_NOTHING_MESSAGE = '×';
/** Shown after `f`: the next move key sets the flag of that neighbour (docs/spec.md "フラグ操作の詳細"). */
export const FLAG_WAIT_MESSAGE = 'FLAG ?';

/** The marks of the game-over legend row: a bomb (orange), a known safe cell (green), a wrong flag (purple). */
export const LEGEND_MARKS = [
    { text: '*', color: '#ffb347' },
    { text: '○', color: '#7bed9f' },
    { text: '×', color: '#a29bfe' }
] as const;
/** All legend marks in one string (the width check and the spec refer to it). */
export const LEGEND_TEXT = LEGEND_MARKS.map((mark) => mark.text).join('  ');

/** First input kind of a page: touch when the device reports touch points, keys otherwise. */
export const initialInputKind = (maxTouchPoints: number | undefined): InputKind =>
    (maxTouchPoints ?? 0) > 0 ? 'touch' : 'keys';

/** Input kind after a key press / a pointer press (`wasTouch`: the pointer is a finger, not a mouse). */
export const inputKindOfKey = (): InputKind => 'keys';
export const inputKindOfPointer = (wasTouch: boolean): InputKind => (wasTouch ? 'touch' : 'keys');

/** The floor entered: the floor label (`B1F`), the same for keys and touch (the first-move guide shows the controls). */
export const stageStartMessage = (stageNo: number): string => floorLabel(stageNo);

/** Death: the grave marker, and on keys the two quick keys with their common words. */
export const diedMessage = (input: InputKind): string =>
    input === 'keys' ? '†  R RETRY  T TITLE' : '†';

export const flagModeMessage = (on: boolean): string => (on ? 'FLAG ON' : 'FLAG OFF');

/** Message of a flag operation: `after` is the target cell's flag after the toggle, null when nothing changed. */
export const flagMessage = (after: boolean | null): string => {
    if (after === null) {
        return 'FLAG ×';
    }
    return after ? 'FLAG +' : 'FLAG -';
};

export type ResultStatus = 'alive' | 'dead' | 'goal' | 'door';

/**
 * Message of a move or a chord result. `ruleMessage` is the rule's own tag (undefined for a plain move),
 * `opened` the number of cells the action newly opened (or flagged, for `auto-flagged`).
 */
export const resultMessage = (
    status: ResultStatus,
    ruleMessage: string | undefined,
    opened: number,
    input: InputKind
): string => {
    if (status === 'dead') {
        return diedMessage(input);
    }
    if (status === 'goal') {
        return GOAL_MESSAGE;
    }
    if (status === 'door') {
        return DOOR_MESSAGE;
    }
    switch (ruleMessage) {
        case 'out-of-bounds':
            return WALL_MESSAGE;
        case 'auto-opened':
            return opened >= 1 ? `+${opened}` : CHORD_NOTHING_MESSAGE;
        case 'auto-flagged':
            return `FLAG +${opened}`;
        case 'not-enough-info':
            return '?';
        case 'chord-not-available':
            return CHORD_NOTHING_MESSAGE;
        case 'flag-overflow':
            return 'FLAG !';
        default:
            return opened >= 1 ? `+${opened}` : MOVE_MESSAGE;
    }
};

/** The status line: `B<n>F  Score:<n - 1>  High:B<h + 1>F` (`h` = the high score). */
export const statusLine = (stageNo: number, highScore: number): string =>
    `${floorLabel(stageNo)}  Score:${stageNo - 1}  High:${depthLabel(highScore)}`;

/**
 * Largest integer font size in [min, max] whose text still fits `availableWidth`. `widthAt(size)` is the
 * text's width at that size; when even `min` does not fit, `min` is returned with `wrap: true`.
 */
export const fitFontSize = (
    widthAt: (size: number) => number,
    availableWidth: number,
    max: number = STATUS_FONT_MAX,
    min: number = STATUS_FONT_MIN
): { size: number; wrap: boolean } => {
    for (let size = max; size >= min; size -= 1) {
        if (widthAt(size) <= availableWidth) {
            return { size, wrap: false };
        }
    }
    return { size: min, wrap: true };
};

/** Height of the HUD band: the lowest row bottom plus `padding`; 0 (no band) when there is no row. */
export const hudBandHeight = (rowBottoms: number[], padding: number = HUD_BAND_PADDING): number =>
    rowBottoms.length === 0 ? 0 : Math.max(...rowBottoms) + padding;

/** Wrap width of the message and status rows: the screen minus the same margin on both sides. */
export const hudRowWidth = (screenWidth: number): number => screenWidth - 2 * HUD_LEFT;
