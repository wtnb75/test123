// The measurement behind stage 4's goal and moves (docs/spec/stages.md "4 面目の目標と手数の根拠"): a bot that
// always plays the hint's move goes through the stages in order, 200 seeds.
import { describe, expect, it } from 'vitest';
import { findHint } from './hint';
import { Round } from './round';
import { STAGES, type StageDef } from './stages';
import { seeded } from './testing';

/** Plays one stage with the hint's moves until it is cleared or the moves run out. */
function playStage(rng: () => number, stage: StageDef, score: number) {
    const round = new Round(rng, { stages: [stage], score });
    let end = '';
    while (end !== 'ending' && end !== 'allClear') {
        const move = findHint(round.board, round.kinds, round.partners);
        if (!move) throw new Error('no move on a board that should have one');
        const out = round.swap(move[0], move[1]);
        if (!out.accepted) throw new Error('the hint move was refused');
        end = out.next;
        if (end === 'shuffle') round.reshuffle();
    }
    return { score: round.score, clear: end === 'allClear' };
}

describe('clear rates of the hint bot', () => {
    it('stage 4 is the hardest stage and still clearable most of the time', () => {
        const reached = STAGES.map(() => 0);
        const cleared = STAGES.map(() => 0);
        for (let seed = 1; seed <= 200; seed++) {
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
        expect(rate[3]).toBeLessThan(rate[2]);
        expect(rate[3]).toBeGreaterThan(0.65);
        expect(rate[3]).toBeLessThan(0.85);
    }, 60000);
});
