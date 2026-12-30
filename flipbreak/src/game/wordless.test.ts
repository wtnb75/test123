import { describe, expect, it } from 'vitest';

// The game screens show no Japanese except the game name (AGENTS.md 4.7). Comments refer to the Japanese
// spec, so only string and template literals are checked (tests excluded).
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const GAME_NAME = 'フリップブレイク';

/** String and template literals of a TypeScript source, without comments. */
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
        } else if (c === "'" || c === '"') {
            const quote = c;
            i += 1;
            let s = '';
            while (i < source.length && source[i] !== quote) {
                if (source[i] === '\\') {
                    s += source[i + 1] ?? '';
                    i += 2;
                } else {
                    s += source[i];
                    i += 1;
                }
            }
            i += 1;
            out.push(s);
        } else if (c === '`') {
            i += 1;
            let s = '';
            while (i < source.length && source[i] !== '`') {
                if (source[i] === '\\') {
                    s += source[i + 1] ?? '';
                    i += 2;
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

describe('flipbreak screens are wordless', () => {
    const sources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const files = Object.entries(sources).filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('.d.ts'));

    it('finds the game sources (not a vacuous pass)', () => {
        expect(files.length).toBeGreaterThan(10);
        expect(files.map(([path]) => path)).toEqual(expect.arrayContaining(['./scenes/Title.ts', './scenes/Game.ts', './scenes/Result.ts']));
    });

    it('the scanner reads strings and templates but not comments', () => {
        const sample = "const a = 'あ'; // 'い'\nconst b = `う${x}`; /* 'え' */";
        expect(stringLiterals(sample)).toEqual(['あ', 'う${x}']);
    });

    it('no string literal of the game sources (tests excluded) contains Japanese except the game name', () => {
        let literals = 0;
        const offenders: string[] = [];
        for (const [path, source] of files) {
            for (const literal of stringLiterals(source)) {
                literals += 1;
                if (JAPANESE.test(literal) && !literal.includes(GAME_NAME)) offenders.push(`${path}: ${literal}`);
            }
        }
        expect(literals).toBeGreaterThan(50);
        expect(offenders).toEqual([]);
    });

    it('keeps the game name on the Title and the common English words on the screens', () => {
        expect(sources['./scenes/Title.ts']).toContain(GAME_NAME);
        expect(sources['./scenes/Title.ts']).toContain('START');
        expect(sources['./scenes/Result.ts']).toContain('RETRY');
        expect(sources['./scenes/Result.ts']).toContain('TITLE');
        expect(sources['./scenes/Game.ts']).toContain('PAUSED');
    });
});
