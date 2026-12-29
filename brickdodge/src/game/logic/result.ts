// Input while the result is on screen (pure; no Phaser).
import { resultInputReady } from 'input';
import { inBox, RESULT_TITLE_BUTTON } from './layout';

export type ResultAction = 'retry' | 'title' | null;

/** Only presses made after the result has been up for a moment count. */
export function accepting(age: number): boolean {
    return resultInputReady(age * 1000);
}

export function pressAction(age: number, x: number, y: number): ResultAction {
    if (!accepting(age)) return null;
    return inBox(x, y, RESULT_TITLE_BUTTON) ? 'title' : 'retry';
}

export function keyAction(age: number, code: string): ResultAction {
    if (!accepting(age)) return null;
    if (code === 'Escape') return 'title';
    return code === 'Space' || code === 'Enter' ? 'retry' : null;
}
