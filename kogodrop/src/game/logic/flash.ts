// The correct/wrong flash (docs/spec.md "正誤フラッシュ表示のルール").

import type { ExampleSentence } from './types';
import { findExampleSentence } from './kogodrop';

export const FLASH_DURATION_CORRECT_MS = 1200;
export const FLASH_DURATION_WRONG_MS = 2500;
export const FLASH_DURATION_WRONG_WITH_EXAMPLE_MS = 4000;

/** Example sentence under the flash meaning: 20 logical px is 11.5 px on the smallest screen (375 x 550, scale 0.573). */
export const FLASH_EXAMPLE_FONT_PX = 20;

export interface FlashPlan {
    durationMs: number;
    /** The example sentence to show under the meaning (only a wrong answer with a verified example). */
    example?: ExampleSentence;
}

/**
 * A wrong answer with a verified example shows one example sentence and holds the flash for 4 seconds.
 * A correct answer and a word with no verified example keep the existing layout and timings.
 */
export function planFlash(correct: boolean, word: string, examples: ExampleSentence[]): FlashPlan {
    if (correct) return { durationMs: FLASH_DURATION_CORRECT_MS };
    const example = findExampleSentence(word, examples);
    return example
        ? { durationMs: FLASH_DURATION_WRONG_WITH_EXAMPLE_MS, example }
        : { durationMs: FLASH_DURATION_WRONG_MS };
}
