// The measurement behind the stages' goals and moves (docs/spec/stages.md): a bot that always plays the
// hint's move goes through the stages in order, 400 seeds.
import { describe, expect, it } from 'vitest';
import { findHint, findSlideHint } from './hint';
import { Round } from './round';
import { STAGES, type StageDef } from './stages';
import { seeded } from './testing';

/** Plays one stage with the hint's moves until it is cleared or the moves run out. */
function playStage(rng: () => number, stage: StageDef, score: number) {
    const round = new Round(rng, { stages: [stage], score });
    let end = '';
    while (end !== 'ending' && end !== 'allClear') {
        let out;
        if (stage.slide) {
            const move = findSlideHint(round.board, round.kinds);
            if (!move) throw new Error('no move on a board that should have one');
            out = round.slide(move.from, move.dir);
        } else {
            const move = findHint(round.board, round.kinds, round.partners);
            if (!move) throw new Error('no move on a board that should have one');
            out = round.swap(move[0], move[1]);
        }
        if (!out.accepted) throw new Error('the hint move was refused');
        end = out.next;
        if (end === 'shuffle') round.reshuffle();
    }
    return { score: round.score, clear: end === 'allClear' };
}

describe('clear rates of the hint bot', () => {
    it('the stages after stage 3 are harder than the first three and each is still clearable most of the time', () => {
        const reached = STAGES.map(() => 0);
        const cleared = STAGES.map(() => 0);
        // 800 seeds: with the cross stone (docs/spec/special-gems.md) the 400-seed sample is too noisy at the
        // edges of the 60-85% guard; the goal table and measurement are re-measured in B-200.
        for (let seed = 1; seed <= 800; seed++) {
            const rng = seeded(seed);
            let score = 0;
            for (const [i, stage] of STAGES.entries()) {
                reached[i]++;
                const result = playStage(rng, stage, score);
                if (!result.clear) break;
                cleared[i]++;
                score = result.score;
            }
        }
        const rate = cleared.map((n, i) => n / reached[i]);
        for (let i = 3; i < STAGES.length; i++) {
            expect(rate[i]).toBeLessThan(rate[2]);
            expect(rate[i]).toBeGreaterThan(0.6);
            expect(rate[i]).toBeLessThan(0.85);
            expect(reached[i]).toBeGreaterThan(20); // the measurement reaches every stage
        }
        expect(cleared[STAGES.length - 1]).toBeGreaterThan(0); // some plays clear all 12 stages
    }, 300000);
});
