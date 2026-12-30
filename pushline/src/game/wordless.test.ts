import { describe, expect, it } from 'vitest';

// The game screens show no Japanese (AGENTS.md 4.7); the game name "pushline" is ASCII. Comments are
// English too, so scanning the whole non-test source is stricter than checking string literals only and
// catches stray text.
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const rawSources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('pushline screens are wordless', () => {
    it('has no Japanese anywhere in the non-test source', () => {
        const entries = Object.entries(rawSources).filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('.d.ts'));
        expect(entries.length).toBeGreaterThan(10);
        const bad: { path: string; line: number; text: string }[] = [];
        for (const [path, content] of entries) {
            content.split('\n').forEach((text, i) => {
                if (JAPANESE.test(text)) bad.push({ path, line: i + 1, text });
            });
        }
        expect(bad).toEqual([]);
    });

    it('keeps the game name and the Start button on the Title screen', () => {
        const title = rawSources['./scenes/Title.ts'];
        expect(title).toContain('pushline');
        expect(title).toContain('Start');
    });
});
