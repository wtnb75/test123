// Result screen stats (docs/spec.md "Result"): the highest combo and the typing accuracy.

/** Typing accuracy in whole percent (floored), or null when no letter was typed. Integer maths avoids 28.99 -> 28. */
export function accuracyPercent(hits: number, keystrokes: number): number | null {
    if (keystrokes <= 0) return null;
    return Math.floor((hits * 100) / keystrokes);
}

export const formatMaxCombo = (maxCombo: number): string => `MAX COMBO ${maxCombo}`;

export const formatAccuracy = (hits: number, keystrokes: number): string => {
    const pct = accuracyPercent(hits, keystrokes);
    return pct === null ? 'ACCURACY --' : `ACCURACY ${pct}%`;
};
