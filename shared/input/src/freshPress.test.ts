import { describe, expect, it } from 'vitest';
import { FreshPressGate } from './index';

const LEFT = 37;
const UP = 38;
const held = (keyCode: number) => ({ isDown: true, keyCode });

describe('FreshPressGate', () => {
    it('treats a held key as held before any pause, even from auto-repeat alone', () => {
        const gate = new FreshPressGate();
        gate.noteKeyDown(LEFT, true);
        expect(gate.isHeld(held(LEFT))).toBe(true);
    });

    it('never treats a released key as held', () => {
        const gate = new FreshPressGate();
        gate.noteKeyDown(LEFT, false);
        expect(gate.isHeld({ isDown: false, keyCode: LEFT })).toBe(false);
    });

    it('ignores a key that only auto-repeats after a pause', () => {
        const gate = new FreshPressGate();
        gate.noteKeyDown(LEFT, false);
        gate.requireFreshPress();
        gate.noteKeyDown(LEFT, true);
        expect(gate.isHeld(held(LEFT))).toBe(false);
    });

    it('accepts a key pressed anew after the pause began, also while it repeats', () => {
        const gate = new FreshPressGate();
        gate.requireFreshPress();
        gate.noteKeyDown(LEFT, false);
        gate.noteKeyDown(LEFT, true);
        expect(gate.isHeld(held(LEFT))).toBe(true);
    });

    it('judges each key on its own', () => {
        const gate = new FreshPressGate();
        gate.requireFreshPress();
        gate.noteKeyDown(UP, false);
        expect(gate.isHeld(held(UP))).toBe(true);
        expect(gate.isHeld(held(LEFT))).toBe(false);
    });

    it('requires a fresh press again after a second pause', () => {
        const gate = new FreshPressGate();
        gate.requireFreshPress();
        gate.noteKeyDown(LEFT, false);
        gate.requireFreshPress();
        gate.noteKeyDown(LEFT, true);
        expect(gate.isHeld(held(LEFT))).toBe(false);
    });
});
