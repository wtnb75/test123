import { describe, expect, it } from 'vitest';

// The game screens show no Japanese (AGENTS.md 4.7). Comments are English too, so scanning the whole
// non-test source is stricter than checking string literals only and catches stray text.
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const rawSources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('minoclimb screens are wordless', () => {
    it('has no Japanese text anywhere in the non-test source (the game name is MINOCLIMB)', () => {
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
});
