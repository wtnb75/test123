import { describe, expect, it } from 'vitest';
import {
    CHORD_NOTHING_MESSAGE,
    DOOR_MESSAGE,
    ENTER_ROOM_MESSAGE,
    FLAG_WAIT_MESSAGE,
    GOAL_MESSAGE,
    LEGEND_GAP,
    LEGEND_MARKS,
    LEGEND_TEXT,
    MOVE_MESSAGE,
    WALL_MESSAGE,
    diedMessage,
    fitFontSize,
    flagMessage,
    flagModeMessage,
    hudBandHeight,
    hudRowWidth,
    initialInputKind,
    inputKindOfKey,
    inputKindOfPointer,
    resultMessage,
    stageStartMessage,
    statusLine
} from './hudText';

// Expected values are the tokens written in docs/spec/hud.md "メッセージの文言".
describe('resultMessage', () => {
    it('counts the cells a move opened after a plus', () => {
        expect(resultMessage('alive', undefined, 1, 'touch')).toBe('+1');
        expect(resultMessage('alive', undefined, 2, 'touch')).toBe('+2');
    });

    it('shows the move mark when a move opened nothing new', () => {
        expect(resultMessage('alive', undefined, 0, 'keys')).toBe(MOVE_MESSAGE);
        expect(MOVE_MESSAGE).toBe('•');
    });

    it('marks a move out of the board with the cross', () => {
        expect(resultMessage('alive', 'out-of-bounds', 0, 'keys')).toBe(WALL_MESSAGE);
        expect(WALL_MESSAGE).toBe('×');
    });

    it('describes a chord that opened cells and one that opened none', () => {
        expect(resultMessage('alive', 'auto-opened', 3, 'keys')).toBe('+3');
        expect(resultMessage('alive', 'auto-opened', 1, 'keys')).toBe('+1');
        expect(resultMessage('alive', 'auto-opened', 0, 'keys')).toBe(CHORD_NOTHING_MESSAGE);
        expect(CHORD_NOTHING_MESSAGE).toBe('×');
    });

    it('counts the flagged cells of an auto-flag chord after FLAG +', () => {
        expect(resultMessage('alive', 'auto-flagged', 1, 'keys')).toBe('FLAG +1');
        expect(resultMessage('alive', 'auto-flagged', 2, 'keys')).toBe('FLAG +2');
    });

    it('maps the chord refusals to symbols and short words', () => {
        expect(resultMessage('alive', 'not-enough-info', 0, 'keys')).toBe('?');
        expect(resultMessage('alive', 'chord-not-available', 0, 'keys')).toBe(CHORD_NOTHING_MESSAGE);
        expect(resultMessage('alive', 'flag-overflow', 0, 'keys')).toBe('FLAG !');
    });

    it('reports a death by any cause with the grave mark, and on keys the R / T words', () => {
        for (const tag of ['bomb-without-flag', 'false-flag', undefined]) {
            expect(resultMessage('dead', tag, 0, 'keys')).toBe('†  R RETRY  T TITLE');
            expect(resultMessage('dead', tag, 0, 'touch')).toBe('†');
        }
    });

    it('reports reaching the goal with the down-stairs mark and no cell count', () => {
        expect(resultMessage('goal', undefined, 5, 'keys')).toBe(GOAL_MESSAGE);
        expect(GOAL_MESSAGE).toBe('▼');
    });

    it('shows the corridor arrow when a door is reached', () => {
        expect(resultMessage('door', undefined, 0, 'keys')).toBe(DOOR_MESSAGE);
        expect(DOOR_MESSAGE).toBe('→');
    });

    it('lets a death win over a goal-or-open count in the same result', () => {
        expect(resultMessage('dead', 'auto-opened', 4, 'touch')).toBe(diedMessage('touch'));
    });
});

describe('fixed tokens', () => {
    it('shows the floor label at a stage start, the same for keys and touch', () => {
        expect(stageStartMessage(7)).toBe('B7F');
        expect(stageStartMessage(1)).toBe('B1F');
        expect(stageStartMessage(100)).toBe('B100F');
    });

    it('names the flag wait and the flag mode in short words', () => {
        expect(FLAG_WAIT_MESSAGE).toBe('FLAG ?');
        expect(flagModeMessage(true)).toBe('FLAG ON');
        expect(flagModeMessage(false)).toBe('FLAG OFF');
    });

    it('tells a set flag, an unset flag and a flag operation that changed nothing apart', () => {
        expect(flagMessage(true)).toBe('FLAG +');
        expect(flagMessage(false)).toBe('FLAG -');
        expect(flagMessage(null)).toBe('FLAG ×');
    });

    it('greets a room with the player mark', () => {
        expect(ENTER_ROOM_MESSAGE).toBe('@');
    });

    it('keeps the legend to three coloured marks that fit the narrowest screen', () => {
        expect(LEGEND_MARKS.map((mark) => mark.text)).toEqual(['*', '○', '×']);
        expect(LEGEND_MARKS.map((mark) => mark.color)).toEqual(['#ffb347', '#7bed9f', '#a29bfe']);
        expect(LEGEND_TEXT).toBe('*  ○  ×');
        // 12 px monospace: 0.6 em per char, plus the two gaps; 320 px wide screen minus 2 x 20 px margin.
        expect(LEGEND_TEXT.length * 0.6 * 12 + 2 * LEGEND_GAP).toBeLessThanOrEqual(320 - 40);
    });

    it('keeps every message token free of sentences and short enough for a 320 px wide screen', () => {
        const tokens = [
            ...LEGEND_MARKS.map((mark) => mark.text),
            FLAG_WAIT_MESSAGE,
            GOAL_MESSAGE,
            DOOR_MESSAGE,
            ENTER_ROOM_MESSAGE,
            WALL_MESSAGE,
            MOVE_MESSAGE,
            CHORD_NOTHING_MESSAGE,
            stageStartMessage(100),
            diedMessage('keys'),
            diedMessage('touch'),
            flagModeMessage(true),
            flagMessage(true),
            flagMessage(false),
            flagMessage(null),
            resultMessage('alive', 'auto-flagged', 100, 'touch'),
            resultMessage('alive', 'flag-overflow', 0, 'touch')
        ];
        for (const token of tokens) {
            // A token is not a sentence: no full stop, and at most 20 chars (14 px x 0.6 x 20 = 168 px).
            expect(token).not.toMatch(/\./);
            expect(token.length).toBeLessThanOrEqual(20);
            expect(token.length * 0.6 * 14).toBeLessThanOrEqual(hudRowWidth(320));
        }
    });
});

describe('statusLine', () => {
    it('writes the floor, score (floor - 1) and the deepest floor reached (high score + 1) in the rogue format', () => {
        expect(statusLine(5, 9)).toBe('B5F  Score:4  High:B10F');
        expect(statusLine(1, 0)).toBe('B1F  Score:0  High:B1F');
        expect(statusLine(100, 99)).toBe('B100F  Score:99  High:B100F');
    });
});

describe('fitFontSize', () => {
    const modelWidth = (text: string) => (size: number) => (text.length * 6 * size) / 10;

    it('keeps 18 px when the text fits (22 chars x 0.6 x 18 = 237.6 <= 260)', () => {
        expect(fitFontSize(modelWidth('B1F  Score:0  High:B1F'), 260)).toEqual({ size: 18, wrap: false });
    });

    it('steps down 1 px at a time to the largest size that fits (27 chars: 16 px at 260)', () => {
        expect(fitFontSize(modelWidth('B100F  Score:99  High:B100F'), 260)).toEqual({ size: 16, wrap: false });
    });

    it('falls back to 14 px and asks for wrapping when 14 px does not fit (27 chars at 190)', () => {
        expect(fitFontSize(modelWidth('B100F  Score:99  High:B100F'), 190)).toEqual({ size: 14, wrap: true });
    });

    it('accepts the exact boundary of 14 px without wrapping', () => {
        // 27 x 0.6 x 14 = 226.8
        expect(fitFontSize(modelWidth('B100F  Score:99  High:B100F'), 226.8)).toEqual({ size: 14, wrap: false });
    });

    it('keeps the main status line inside both widths of the item used in the layout test', () => {
        for (const width of [375, 667, 390, 1280]) {
            const fit = fitFontSize(modelWidth(statusLine(100, 99)), hudRowWidth(width));
            expect(fit.wrap).toBe(false);
            expect(fit.size).toBeGreaterThanOrEqual(14);
        }
    });
});

describe('hudRowWidth', () => {
    it('leaves the left margin on both sides', () => {
        expect(hudRowWidth(390)).toBe(350);
        expect(hudRowWidth(1280)).toBe(1240);
        expect(hudRowWidth(320)).toBe(280);
    });
});

describe('input kind', () => {
    it('starts as touch when the device has touch points and as keys otherwise', () => {
        expect(initialInputKind(5)).toBe('touch');
        expect(initialInputKind(1)).toBe('touch');
        expect(initialInputKind(0)).toBe('keys');
        expect(initialInputKind(undefined)).toBe('keys');
    });

    it('switches to keys on a key press and on a mouse press, to touch on a finger', () => {
        expect(inputKindOfKey()).toBe('keys');
        expect(inputKindOfPointer(false)).toBe('keys');
        expect(inputKindOfPointer(true)).toBe('touch');
    });
});

describe('hudBandHeight', () => {
    it('ends the band one padding below the lowest row', () => {
        expect(hudBandHeight([25, 48], 6)).toBe(54);
        expect(hudBandHeight([25, 48, 66], 6)).toBe(72);
        expect(hudBandHeight([42, 66], 6)).toBe(72);
    });

    it('does not depend on the order of the rows', () => {
        expect(hudBandHeight([66, 25, 48], 6)).toBe(72);
    });

    it('uses the spec padding (6 px) by default and draws no band without rows', () => {
        expect(hudBandHeight([50])).toBe(56);
        expect(hudBandHeight([])).toBe(0);
    });

    it('grows when a row grows (a wrapped message or the legend row appears)', () => {
        expect(hudBandHeight([25, 48, 66], 6)).toBeGreaterThan(hudBandHeight([25, 48], 6));
    });
});
