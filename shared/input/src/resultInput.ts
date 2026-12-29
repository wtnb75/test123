/** How long a result screen ignores input after it comes up, in milliseconds (the same in every game). */
export const RESULT_INPUT_MS = 500;

/** Whether a result screen that has been up for `elapsedMs` takes buttons, taps and keys yet. */
export const resultInputReady = (elapsedMs: number): boolean => elapsedMs >= RESULT_INPUT_MS;
