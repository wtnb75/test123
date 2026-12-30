import { describe, expect, it } from 'vitest';
import { CPU_DELAY_MS, START_REVEAL_MS } from '../params';
import { CPU, PLAYER, type Owner } from './rules';
import { nextFirst, opening } from './turnReveal';

const SIDES: Owner[] = [PLAYER, CPU];

describe('nextFirst', () => {
    it.each([
        [PLAYER, CPU],
        [CPU, PLAYER],
    ] as [Owner, Owner][])('makes the other side first in the next game after %i', (first, next) => {
        expect(nextFirst(first)).toBe(next);
    });
});

describe('opening', () => {
    it.each(SIDES)('keeps the board input closed while the first side %i is revealed', (first) => {
        expect(opening(first, 0)).toEqual({ revealing: true, inputOpen: false, cpuDue: false });
        expect(opening(first, START_REVEAL_MS - 1).inputOpen).toBe(false);
    });

    it.each(SIDES)('opens the board input as soon as the reveal ends when the first side is %i', (first) => {
        expect(opening(first, START_REVEAL_MS)).toEqual({ revealing: false, inputOpen: true, cpuDue: false });
    });

    it('lets the CPU move only after the reveal and its own wait when the CPU is first', () => {
        expect(opening(CPU, START_REVEAL_MS - 1).cpuDue).toBe(false);
        expect(opening(CPU, START_REVEAL_MS).cpuDue).toBe(false);
        expect(opening(CPU, START_REVEAL_MS + CPU_DELAY_MS - 1).cpuDue).toBe(false);
        expect(opening(CPU, START_REVEAL_MS + CPU_DELAY_MS).cpuDue).toBe(true);
    });

    it('never makes the CPU due when the player is first', () => {
        expect(opening(PLAYER, START_REVEAL_MS + CPU_DELAY_MS).cpuDue).toBe(false);
        expect(opening(PLAYER, START_REVEAL_MS).revealing).toBe(false);
    });
});
