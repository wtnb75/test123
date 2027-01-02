import { describe, expect, it } from 'vitest';
import { resultFor } from './result';
import { BLACK, WHITE } from './rules';

describe('resultFor', () => {
    it('keeps the win and lose words against the CPU', () => {
        expect(resultFor(BLACK, false)).toEqual({ kind: 'text', text: 'YOU WIN' });
        expect(resultFor(WHITE, false)).toEqual({ kind: 'text', text: 'YOU LOSE' });
        expect(resultFor('draw', false)).toEqual({ kind: 'text', text: 'DRAW' });
    });

    it('shows the winner stone colour for two people', () => {
        expect(resultFor(BLACK, true)).toEqual({ kind: 'stone', color: BLACK, text: 'WIN' });
        expect(resultFor(WHITE, true)).toEqual({ kind: 'stone', color: WHITE, text: 'WIN' });
    });

    it('shows DRAW for a two-player draw', () => {
        expect(resultFor('draw', true)).toEqual({ kind: 'text', text: 'DRAW' });
    });
});
