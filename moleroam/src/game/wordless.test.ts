import { describe, expect, it } from 'vitest';

// The game screens show no Japanese (AGENTS.md 4.7). Comments are English too, so scanning the whole non-test
// source is stricter than checking string literals only. The only Japanese allowed is the game name in Title.
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const GAME_NAME = 'モグラ巡り';
const rawSources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('moleroam screens are wordless', () => {
    it('has no Japanese text anywhere in the non-test source besides the game name', () => {
        const entries = Object.entries(rawSources).filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('.d.ts'));
        expect(entries.length).toBeGreaterThan(10);
        const bad: { path: string; line: number; text: string }[] = [];
        for (const [path, content] of entries) {
            content.split('\n').forEach((line, i) => {
                const text = line.split(GAME_NAME).join('');
                if (JAPANESE.test(text)) bad.push({ path, line: i + 1, text: line });
            });
        }
        expect(bad).toEqual([]);
    });

    it('keeps the game name on the Title and no other Japanese in it', () => {
        const title = entriesSource('./scenes/Title.ts');
        expect(title).toContain(GAME_NAME);
        expect(title.split(GAME_NAME).join('')).not.toMatch(JAPANESE);
    });
});

function entriesSource(suffix: string): string {
    const found = Object.entries(rawSources).filter(([path]) => path.endsWith(suffix));
    expect(found).toHaveLength(1);
    return found[0][1];
}
