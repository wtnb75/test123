// Pure, Phaser-free definitions of the wordless screen (AGENTS.md 4.7): the markers that replace the Japanese
// labels, the numbers / symbols / common English words on screen, and the layout of the marker chips.
import type { Best } from 'best-store';
import { START_LEVEL, type HistoryEntry, type Operation, type TurnSlot } from './logic';

/** The pictograms the screens use instead of words. */
export type Marker = 'target' | 'start' | 'current' | 'time' | 'hint';

export const MARKERS: readonly Marker[] = ['target', 'start', 'current', 'time', 'hint'];

/** One distinct colour per marker, so every item is told apart by shape and colour. */
export const MARKER_COLORS: Record<Marker, number> = {
    target: 0xf472b6,
    start: 0x94a3b8,
    current: 0x38bdf8,
    time: 0xfde68a,
    hint: 0xfacc15,
};

/** Colour of the clock marker: the normal timer colour, or the warning colour near the end. */
export function timeMarkerColor(warn: boolean): number {
    return warn ? 0xf87171 : 0xfde68a;
}

/** A marker with its number (or an empty text for an icon-only chip). */
export type MarkerChip = { marker: Marker; text: string };

export interface HudInput {
    level: number;
    target: number;
    initial: number;
    current: number;
    restMs: number;
}

export interface HudView {
    level: string;
    /** The centred row: target, initial value (start) and current value. */
    chips: MarkerChip[];
    time: MarkerChip;
    warn: boolean;
}

/** The header of the play screen: level, three marker chips and the remaining seconds. */
export function gameHud(input: HudInput): HudView {
    const restMs = Math.max(0, input.restMs);
    return {
        level: `Lv. ${input.level}`,
        chips: [
            { marker: 'target', text: String(input.target) },
            { marker: 'start', text: String(input.initial) },
            { marker: 'current', text: String(input.current) },
        ],
        time: { marker: 'time', text: (restMs / 1000).toFixed(1) },
        warn: input.restMs <= 10000,
    };
}

/** The Title pictogram line: a target and a clock with 60 (the time limit). */
export function titleTagline(): MarkerChip[] {
    return [
        { marker: 'target', text: '' },
        { marker: 'time', text: '60' },
    ];
}

export interface ChipMeasure {
    marker: Marker;
    text: string;
    textWidth: number;
}

export interface ChipLayoutOptions {
    iconSize: number;
    iconGap: number;
    chipGap: number;
    maxWidth: number;
}

/** Logical px sizes of a chip row: the icon box, the gap to its number, the gap between chips, and the row limit. */
export const CHIP_LAYOUT: ChipLayoutOptions = {
    iconSize: 24,
    iconGap: 8,
    chipGap: 28,
    maxWidth: 456,
};

export interface ChipPlacement {
    marker: Marker;
    text: string;
    textWidth: number;
    iconCenterX: number;
    textX: number;
}

export interface ChipRowLayout {
    placements: ChipPlacement[];
    /** 1, or less when the row had to shrink to fit maxWidth (the Scene scales the icons and texts by it). */
    scale: number;
}

/** Lays a row of chips out centred on centerX; each chip is [icon][gap][number]. */
export function layoutChips(
    chips: ChipMeasure[],
    centerX: number,
    options: Partial<ChipLayoutOptions> = {},
): ChipRowLayout {
    if (chips.length === 0) return { placements: [], scale: 1 };
    const { iconSize, iconGap, chipGap, maxWidth } = { ...CHIP_LAYOUT, ...options };
    const natural = chips.reduce((sum, chip) => sum + iconSize + iconGap + chip.textWidth, 0)
        + chipGap * (chips.length - 1);
    const scale = natural > maxWidth && natural > 0 ? maxWidth / natural : 1;
    const size = iconSize * scale;
    const gap = iconGap * scale;
    const between = chipGap * scale;
    let cursor = centerX - (natural * scale) / 2;
    const placements = chips.map((chip) => {
        const iconCenterX = cursor + size / 2;
        const textX = cursor + size + gap;
        cursor += size + gap + chip.textWidth * scale + between;
        return { marker: chip.marker, text: chip.text, textWidth: chip.textWidth, iconCenterX, textX };
    });
    return { placements, scale };
}

export interface RightChipLayout {
    iconCenterX: number;
    textX: number;
    scale: number;
}

/** Lays one chip out right-aligned at rightX: the number ends there, its icon sits to the left. */
export function layoutRightChip(
    textWidth: number,
    rightX: number,
    options: Partial<ChipLayoutOptions> = {},
): RightChipLayout {
    const { iconSize, iconGap, maxWidth } = { ...CHIP_LAYOUT, ...options };
    const natural = iconSize + iconGap + textWidth;
    const scale = natural > maxWidth && natural > 0 ? maxWidth / natural : 1;
    const size = iconSize * scale;
    const gap = iconGap * scale;
    const textX = rightX - textWidth * scale;
    return { iconCenterX: textX - gap - size / 2, textX, scale };
}

/** The Title start button: the label and the level it starts from. */
export interface TitleStartButton {
    label: string;
    level: number;
}

export interface TitleStart {
    primary: TitleStartButton;
    /** The `Lv.1` button, shown only when there is a saved level to resume from. */
    secondary: TitleStartButton | null;
}

/** The Title start choices: `▶ Lv.n` + `Lv.1` when the saved reached level is 2 or more; otherwise START (Lv.1). */
export function titleStart(savedLevel: number | null): TitleStart {
    if (savedLevel !== null && savedLevel >= 2) {
        return {
            primary: { label: `▶ Lv.${savedLevel}`, level: savedLevel },
            secondary: { label: `Lv.${START_LEVEL}`, level: START_LEVEL },
        };
    }
    return {
        primary: { label: 'START', level: START_LEVEL },
        secondary: null,
    };
}

export const RESULT_CLEAR = 'CLEAR';
export const RESULT_GAME_OVER = 'GAME OVER';
export const RESULT_CONTINUE = 'CONTINUE';
export const RESULT_TITLE_BUTTON = 'TITLE';
export const BEST_NONE = 'BEST —';

/** The result line of the play screen. */
export function resultStatus(won: boolean): string {
    return won ? RESULT_CLEAR : RESULT_GAME_OVER;
}

/** `BEST Lv.<level> / <score>`, or `BEST —` with no record or one whose label is not `Lv.<digits>` (never shows it). */
export function formatBest(best: Best | null): string {
    if (best === null || !/^Lv\.\d+$/.test(best.label)) return BEST_NONE;
    return `BEST ${best.label} / ${best.score}`;
}

/** The clear score line, e.g. `SCORE 78 / BEST Lv.4 / 120` or `SCORE 78 / BEST —`. */
export function scoreLine(score: number, best: Best | null): string {
    return `SCORE ${score} / ${formatBest(best)}`;
}

/** How long the first-move guide of the play screen stays (ms of game time). */
export const GUIDE_DURATION_MS = 4000;

/** The choice of the first row to point at: `optionIndex` 4 is the skip button. */
export interface GuideSpot {
    turn: number;
    optionIndex: number;
}

/** Index of `operation` among a row's buttons: the 4 options, then the skip (null) at index 4. 0 if unknown. */
function optionIndexOf(options: Operation[], operation: Operation | null): number {
    const choices: Array<Operation | null> = [...options, null];
    const index = choices.findIndex((choice) => {
        if (choice === null || operation === null) return choice === null && operation === null;
        return choice.label === operation.label;
    });
    return index >= 0 ? index : 0;
}

/**
 * The guide of the first move: the button of the first operation of the shortest solution in the first row
 * (the skip button when it starts with a skip); with no path the first operation button; null with no rows.
 */
export function firstMoveGuide(slots: TurnSlot[], shortestPath: HistoryEntry[]): GuideSpot | null {
    const first = slots[0];
    if (!first) return null;
    const entry = shortestPath[0];
    return { turn: 0, optionIndex: entry ? optionIndexOf(first.options, entry.operation) : 0 };
}

/** The buttons (turn and option index) that press every move of the shortest solution, in order. */
export function solutionClicks(slots: TurnSlot[], shortestPath: HistoryEntry[]): GuideSpot[] {
    return shortestPath.map((entry, turn) => {
        const slot = slots[turn];
        return { turn, optionIndex: slot ? optionIndexOf(slot.options, entry.operation) : 0 };
    });
}

/** Opacity of the pulsing guide (0.6..1.0) at a game time in ms. */
export function guideAlpha(elapsedMs: number): number {
    return 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(elapsedMs / 180));
}
