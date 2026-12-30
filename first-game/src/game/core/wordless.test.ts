import { describe, expect, it } from 'vitest';
import * as ts from 'typescript';
import { padBaseRadius } from './boardFit';
import { exitMarkers } from './floorLayout';
import { floorLabel, depthLabel } from './floorLabel';
import { fadeLabel } from './floorFade';
import { graveArt } from './gravePanel';
import {
    CHORD_NOTHING_MESSAGE,
    DOOR_MESSAGE,
    ENTER_ROOM_MESSAGE,
    FLAG_WAIT_MESSAGE,
    GOAL_MESSAGE,
    LEGEND_MARKS,
    LEGEND_TEXT,
    MOVE_MESSAGE,
    WALL_MESSAGE,
    diedMessage,
    flagMessage,
    flagModeMessage,
    resultMessage,
    stageStartMessage,
    statusLine,
    type InputKind
} from './hudText';
import { HIGHSCORE_KEY, createSessionBest, currentHighScore, parseHighScore, recordScore } from './highScore';
import { controlsLayout } from './mapOverlay';
import { PAD_SETTING_KEY, readPadHidden } from './padSetting';
import { padToggleVisual } from './padToggle';
import { restartButtonLayout } from './restartButtons';
import { titleLayout, titleSettingsLayout } from './title';

// Hiragana, katakana, CJK ideographs (and extension A), half-width katakana, and Japanese punctuation.
const JAPANESE = /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

// Every source file of src (test files excluded), read as text.
const allSources = import.meta.glob('../../**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true
}) as Record<string, string>;
const sources: Record<string, string> = Object.fromEntries(
    Object.entries(allSources).filter(([file]) => !file.endsWith('.test.ts'))
);

type FoundLiteral = { file: string; line: number; text: string };

/** Japanese text inside string and template literals of a TypeScript source; comments are ignored. */
const japaneseLiterals = (file: string, text: string): FoundLiteral[] => {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const found: FoundLiteral[] = [];
    const visit = (node: ts.Node): void => {
        if (
            ts.isStringLiteral(node) ||
            ts.isNoSubstitutionTemplateLiteral(node) ||
            ts.isTemplateHead(node) ||
            ts.isTemplateMiddle(node) ||
            ts.isTemplateTail(node)
        ) {
            if (JAPANESE.test(node.text)) {
                const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
                found.push({ file, line: line + 1, text: node.text });
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
};

const memoryStore = (initial: Record<string, string> = {}) => {
    const data = { ...initial };
    return {
        data,
        getItem: (key: string): string | null => (key in data ? data[key] : null),
        setItem: (key: string, value: string): void => {
            data[key] = value;
        }
    };
};

describe('the source of first-game has no Japanese in its string literals', () => {
    it('scans the source files of src and finds only non-test files', () => {
        const files = Object.keys(sources).sort();
        expect(files.length).toBeGreaterThan(40);
        expect(files.some((file) => file.endsWith('/main.ts'))).toBe(true);
        expect(files.some((file) => file.endsWith('/scenes/Title.ts'))).toBe(true);
        expect(files.some((file) => file.endsWith('.test.ts'))).toBe(false);
        // The comments are Japanese (so the scan has to separate comments from literals); the game name is not.
        expect(Object.values(sources).some((text) => JAPANESE.test(text))).toBe(true);
        expect(JAPANESE.test('Minefield Rogue')).toBe(false);
    });

    it('finds a Japanese string literal in a sample but ignores comments and plain strings', () => {
        expect(japaneseLiterals('sample.ts', "// 日本語のコメント\nconst x = 'Pad';\n")).toEqual([]);
        const single = japaneseLiterals('sample.ts', "// comment\nconst x = 'パッド';\n");
        expect(single).toEqual([{ file: 'sample.ts', line: 2, text: 'パッド' }]);
        expect(japaneseLiterals('sample.ts', 'const x = `表示${1}中`;\n')).toHaveLength(2);
        expect(japaneseLiterals('sample.ts', 'const x = `状態`;\n')).toHaveLength(1);
    });

    it('finds no Japanese string literal in first-game/src (the game name excepted, and it is not Japanese)', () => {
        const offenders = Object.keys(sources)
            .sort()
            .flatMap((file) => japaneseLiterals(file, sources[file]));
        expect(offenders).toEqual([]);
    });
});

describe('an old version’s Japanese record does not put Japanese on screen', () => {
    const oldStore = () => memoryStore({
        [HIGHSCORE_KEY]: JSON.stringify({ score: 4, label: '地下4階' }),
        [PAD_SETTING_KEY]: '隠す',
        'minefield-rogue-start-stage': '3'
    });

    it('reads the old high score by its number, shows the controls and saves the new label in symbols only', () => {
        const store = oldStore();
        expect(parseHighScore(store.getItem(HIGHSCORE_KEY))).toBe(4);
        const session = createSessionBest();
        expect(currentHighScore(store, HIGHSCORE_KEY, session)).toBe(4);
        recordScore(store, HIGHSCORE_KEY, session, 5);
        expect(store.data[HIGHSCORE_KEY]).toBe(JSON.stringify({ score: 5, label: 'B6F' }));
        expect(readPadHidden(store)).toBe(false);
        expect(JAPANESE.test(JSON.stringify(padToggleVisual(readPadHidden(store))))).toBe(false);
    });

    it('shows no Japanese in any string the game puts on screen, with the old record loaded', () => {
        const store = oldStore();
        const high = currentHighScore(store, HIGHSCORE_KEY, createSessionBest());
        const inputs: InputKind[] = ['keys', 'touch'];
        const ruleMessages = [undefined, 'out-of-bounds', 'auto-opened', 'auto-flagged', 'not-enough-info', 'chord-not-available', 'flag-overflow'];
        const statuses = ['alive', 'dead', 'goal', 'door'] as const;
        const shown: string[] = [
            stageStartMessage(5),
            statusLine(5, high),
            statusLine(100, 99),
            LEGEND_TEXT,
            FLAG_WAIT_MESSAGE,
            GOAL_MESSAGE,
            DOOR_MESSAGE,
            ENTER_ROOM_MESSAGE,
            WALL_MESSAGE,
            MOVE_MESSAGE,
            CHORD_NOTHING_MESSAGE,
            floorLabel(5),
            depthLabel(4),
            fadeLabel(2),
            ...LEGEND_MARKS.map((mark) => mark.text),
            ...inputs.flatMap((input) => [
                diedMessage(input),
                flagModeMessage(true),
                flagModeMessage(false),
                flagMessage(true),
                flagMessage(false),
                flagMessage(null),
                ...statuses.flatMap((status) =>
                    ruleMessages.flatMap((tag) =>
                        [0, 1, 2, 7].map((k) => resultMessage(status, tag, k, input))
                    )
                )
            ]),
            ...['A', 'B', 'C'].flatMap((variant) =>
                (['mine', 'false-flag'] as const).flatMap((cause) =>
                    [true, false].flatMap((record) =>
                        graveArt(variant as 'A' | 'B' | 'C', { stageNo: 5, cause, high, record }).map((row) => row.text)
                    )
                )
            ),
            ...exitMarkers(
                [
                    { x: -100, y: 0, label: 'DOOR' },
                    { x: 500, y: 500, label: 'GOAL' }
                ],
                { left: 0, top: 0, width: 300, height: 200 }
            ).map((marker) => marker.text)
        ];
        expect(shown.length).toBeGreaterThan(100);
        for (const text of shown) {
            expect(JAPANESE.test(text), text).toBe(false);
        }
    });
});

describe('tap targets are at least 44 px and the checked layouts stay on the screen', () => {
    const sizes = [
        [375, 550],
        [667, 310],
        [390, 844],
        [1280, 720]
    ] as const;

    it('Title: the Start button and the pad toggle are 44 px or larger and inside the screen', () => {
        for (const [width, height] of sizes) {
            const start = titleLayout(width, height);
            const settings = titleSettingsLayout(width);
            expect(start.buttonWidth).toBeGreaterThanOrEqual(44);
            expect(start.buttonHeight).toBeGreaterThanOrEqual(44);
            expect(settings.width).toBeGreaterThanOrEqual(44);
            expect(settings.height).toBeGreaterThanOrEqual(44);
            expect(settings.centerX + settings.width / 2).toBeLessThanOrEqual(width);
            expect(settings.centerY + settings.height / 2).toBeLessThanOrEqual(height);
            expect(settings.centerY - settings.height / 2).toBeGreaterThan(start.nameY + start.fontSize / 2);
        }
    });

    it('Game: the virtual pad, FLAG and MAP have an at least 44 px hit target', () => {
        for (const [width, height] of sizes) {
            const controls = controlsLayout(width, height);
            expect(controls.flag.size).toBeGreaterThanOrEqual(44);
            expect(controls.flag.hitRadius * 2).toBeGreaterThanOrEqual(44);
            expect(controls.map.size).toBeGreaterThanOrEqual(44);
            expect(controls.map.hitRadius * 2).toBeGreaterThanOrEqual(44);
            expect(padBaseRadius(controls.compact) * 2).toBeGreaterThanOrEqual(44);
            expect(controls.flag.x + controls.flag.size / 2).toBeLessThanOrEqual(width);
            expect(controls.flag.y + controls.flag.size / 2).toBeLessThanOrEqual(height);
            expect(controls.map.y - controls.map.size / 2).toBeGreaterThanOrEqual(0);
        }
    });

    it('Game over: the RETRY / NEW GAME / TITLE buttons are 44 px high, 140 wide and inside the screen', () => {
        for (const [width, height] of sizes) {
            const buttons = restartButtonLayout(width, height);
            for (const box of Object.values(buttons)) {
                expect(box.width).toBe(140);
                expect(box.height).toBeGreaterThanOrEqual(44);
                expect(box.x - box.width / 2).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width / 2).toBeLessThanOrEqual(width);
                expect(box.y - box.height / 2).toBeGreaterThanOrEqual(0);
                expect(box.y + box.height / 2).toBeLessThanOrEqual(height);
            }
        }
    });
});
