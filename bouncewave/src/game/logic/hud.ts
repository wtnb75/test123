// HUD and hint decisions behind the Game Scene's effects (pure; no Phaser).
import { HINT_PULSE_PERIOD, HINT_TIMEOUT } from '../params';

/** The paddle guide starts to fade once the paddle has moved, or after HINT_TIMEOUT seconds of play. */
export function shouldHideHint(elapsed: number, paddleMoved: boolean): boolean {
    return paddleMoved || elapsed >= HINT_TIMEOUT;
}

/** The start guide's pulse: 0 at the start, rising to 1 at half the period, back to 0 at the period. */
export function hintPulse(elapsed: number): number {
    return (1 - Math.cos((2 * Math.PI * elapsed) / HINT_PULSE_PERIOD)) / 2;
}

/**
 * How many lost hearts the blink shows: the ones lost since the current blink started. A loss while
 * blinking adds to the hearts already blinking; a loss after the blink ended starts counting again.
 * Lives gained back are taken off the blinking hearts first, so the row never exceeds LIVES.
 */
export function blinkCount(blinking: boolean, blinkingNow: number, newlyLost: number, gained = 0): number {
    return (blinking ? Math.max(0, blinkingNow - gained) : 0) + newlyLost;
}

/** The LIFE row: remaining hearts plus `shownLost` lost ones during the "on" half of a blink. */
export function lifeText(remaining: number, shownLost: number): string {
    const hearts = remaining + shownLost;
    return hearts > 0 ? `LIFE ${'♥'.repeat(hearts)}` : 'LIFE';
}
