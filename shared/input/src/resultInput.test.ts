import { describe, expect, it } from 'vitest';
import { RESULT_INPUT_MS, resultInputReady } from './index';

describe('resultInputReady', () => {
    it('ignores input until 500 ms have passed on the result screen', () => {
        expect(RESULT_INPUT_MS).toBe(500);
        expect(resultInputReady(0)).toBe(false);
        expect(resultInputReady(499)).toBe(false);
    });

    it('accepts input from 500 ms on', () => {
        expect(resultInputReady(500)).toBe(true);
        expect(resultInputReady(5000)).toBe(true);
    });
});
