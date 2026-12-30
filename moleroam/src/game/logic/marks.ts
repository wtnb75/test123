// Wordless rule marks (docs/spec.md "wordless screens", docs/spec/title-demo.md "demo marks"): a hit mark and
// colour for a mole, a wrong mark and colour for a cat. Pure text and colours; the Scenes draw them.
import { PARAMS } from '../params';
import { popState, type Pop } from './pop';

/** The symbol of a hit (adds points). U+2713 is a symbol, not a Japanese character. */
export const MARK_HIT = '✓';
/** The symbol of a wrong target (loses points). */
export const MARK_WRONG = '✗';
export const HIT_COLOR = '#ffee58';
export const WRONG_COLOR = '#ff5252';
export const GOLD_COLOR = '#ffc400';
export const CLOCK_COLOR = '#40c4ff';

/** One rule mark shown on the Title: the animal kind, its symbol and points, and the colour. */
export interface RuleMark {
    kind: 'mole' | 'cat';
    mark: string;
    label: string;
    color: string;
}

/** The two rule marks of the Title: a mole gives `scoreMole`, a cat costs `scoreFriend`. */
export const ruleMarks = (): RuleMark[] => [
    { kind: 'mole', mark: MARK_HIT, label: `+${PARAMS.scoreMole}`, color: HIT_COLOR },
    { kind: 'cat', mark: MARK_WRONG, label: `${PARAMS.scoreFriend}`, color: WRONG_COLOR },
];

/** A mark floating over a pop in the Title's demo while it is up. */
export interface DemoMark {
    text: string;
    color: string;
}

/**
 * The mark of a pop in the Title demo: a mole shows the hit mark and its points, a cat shows the wrong mark and
 * its deduction, a golden mole its points and a clock its seconds. Telegraphing or gone pops have none, nor does
 * a bomb (which has no fixed score of its own).
 */
export function demoMark(pop: Pop, now: number): DemoMark | null {
    if (popState(pop, now) !== 'up') return null;
    switch (pop.kind) {
        case 'mole':
            return { text: `${MARK_HIT} +${PARAMS.scoreMole}`, color: HIT_COLOR };
        case 'cat':
            return { text: `${MARK_WRONG} ${PARAMS.scoreFriend}`, color: WRONG_COLOR };
        case 'golden':
            return { text: `${MARK_HIT} +${PARAMS.scoreGolden}`, color: GOLD_COLOR };
        case 'clock':
            return { text: `+${PARAMS.itemTimeBonusMs / 1000}s`, color: CLOCK_COLOR };
        default:
            return null;
    }
}
