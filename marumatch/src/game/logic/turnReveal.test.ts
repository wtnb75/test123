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
    it.each(SIDES)('keeps the board closed until the first side %i is revealed for START_REVEAL_MS', (first) => {
        expect(opening(first).revealEndMs).toBe(START_REVEAL_MS);
    });

    it('lets the player act as soon as the reveal ends when the player is first', () => {
        expect(opening(PLAYER).revealEndMs).toBe(START_REVEAL_MS);
        expect(opening(PLAYER).cpuFirstMoveMs).toBeNull();
    });

    it('makes the CPU wait for the reveal and CPU_DELAY_MS before moving when the CPU is first', () => {
        expect(opening(CPU).cpuFirstMoveMs).toBe(START_REVEAL_MS + CPU_DELAY_MS);
    });

    it.each(SIDES)('lets the first side %i act right after the reveal in two-player mode', (first) => {
        expect(opening(first, true)).toEqual({ revealEndMs: START_REVEAL_MS, cpuFirstMoveMs: null });
    });
});
