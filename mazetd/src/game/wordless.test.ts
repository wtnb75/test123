import { describe, expect, it } from 'vitest';

// The game screens show no Japanese except the game name (AGENTS.md 4.7). Comments refer to the Japanese
// spec, so only string and template literals are checked (tests excluded).
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const GAME_NAME = 'Maze TD';

/** Decodes one escape sequence starting at the backslash `source[i]` into its character. */
function unescapeAt(source: string, i: number): { text: string; next: number } {
    const e = source[i + 1];
    if (e === 'u') {
        if (source[i + 2] === '{') {
            const close = source.indexOf('}', i + 3);
            const code = Number.parseInt(source.slice(i + 3, close), 16);
            if (close > 0 && !Number.isNaN(code)) return { text: String.fromCodePoint(code), next: close + 1 };
        } else {
            const code = Number.parseInt(source.slice(i + 2, i + 6), 16);
            if (!Number.isNaN(code)) return { text: String.fromCodePoint(code), next: i + 6 };
        }
    }
    return { text: e ?? '', next: i + 2 };
}

/** String and template literals of a TypeScript source, without comments (escapes decoded). */
function stringLiterals(source: string): string[] {
    const out: string[] = [];
    let i = 0;
    while (i < source.length) {
        const c = source[i];
        const n = source[i + 1];
        if (c === '/' && n === '/') {
            while (i < source.length && source[i] !== '\n') i += 1;
        } else if (c === '/' && n === '*') {
            i += 2;
            while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
            i += 2;
        } else if (c === "'" || c === '"' || c === '`') {
            const quote = c;
            i += 1;
            let s = '';
            while (i < source.length && source[i] !== quote) {
                if (source[i] === '\\') {
                    const esc = unescapeAt(source, i);
                    s += esc.text;
                    i = esc.next;
                } else {
                    s += source[i];
                    i += 1;
                }
            }
            i += 1;
            out.push(s);
        } else {
            i += 1;
        }
    }
    return out;
}

/** The literal without any occurrence of the game name, so Japanese next to the name is still caught. */
function withoutGameName(literal: string): string {
    return literal.split(GAME_NAME).join('');
}

const sources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('mazetd screens are wordless', () => {
    const files = Object.entries(sources).filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('.d.ts'));

    it('finds the game sources (not a vacuous pass)', () => {
        expect(files.length).toBeGreaterThan(10);
        const names = files.map(([path]) => path);
        expect(names.some((p) => p.endsWith('Title.ts'))).toBe(true);
        expect(names.some((p) => p.endsWith('Game.ts'))).toBe(true);
        expect(names.some((p) => p.endsWith('Result.ts'))).toBe(true);
    });

    it('the scanner reads strings and templates but not comments, decoding escapes', () => {
        const sample = "const a = 'あ'; // 'い'\nconst b = `う${x}`; /* 'え' */ const c = '\\u30b9' + '\\u{30c6}';";
        expect(stringLiterals(sample)).toEqual(['あ', 'う${x}', 'ス', 'テ']);
    });

    it('no string literal of the game sources (tests excluded) contains Japanese except the game name', () => {
        let literals = 0;
        const offenders: string[] = [];
        for (const [path, source] of files) {
            for (const literal of stringLiterals(source)) {
                literals += 1;
                if (JAPANESE.test(withoutGameName(literal))) offenders.push(`${path}: ${literal}`);
            }
        }
        expect(literals).toBeGreaterThan(50);
        expect(offenders).toEqual([]);
        expect(withoutGameName(`${GAME_NAME}を押して${GAME_NAME}`)).toBe('を押して');
    });

    it('keeps the game name on the Title and uses common English words and symbols on the screens', () => {
        const title = files.find(([path]) => path.endsWith('Title.ts'))![1];
        const result = files.find(([path]) => path.endsWith('Result.ts'))![1];
        const game = files.find(([path]) => path.endsWith('Game.ts'))![1];
        expect(title).toContain(GAME_NAME);
        expect(title).toContain('START');
        expect(result).toContain('RETRY');
        expect(result).toContain('TITLE');
        expect(result).toContain('CLEAR!');
        expect(result).toContain('GAME OVER');
        expect(game).toContain('PAUSED');
        expect(game).toContain('WAVE');
    });

    it('uses the documented short tool labels next to the building pictograms on the tool buttons', () => {
        const looks = files.find(([path]) => path.endsWith('looks.ts'))![1];
        const game = files.find(([path]) => path.endsWith('Game.ts'))![1];
        for (const label of ['WALL', 'SHOT', 'SLOW', 'BLAST', 'SELL']) expect(looks).toContain(`'${label}'`);
        expect(game).toContain('toolLabel(');
        expect(game).toContain('drawBuildingGlyph(');
    });
});
