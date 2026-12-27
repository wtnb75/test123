import { describe, expect, it } from 'vitest';
import { RAINBOW, findMatches, hasMove, normalKinds, type Board, type Kind } from './board';
import { findHint, findSlideHint } from './hint';
import { Round } from './round';
import { STAGES } from './stages';
import { seeded } from './testing';

interface Stone {
    r: number;
    c: number;
    color: number;
    kind: Kind;
}

/** A board of a previous stage holding the given special stones (the other cells are normal). */
function carriedBoard(stones: Stone[]): { board: Board; kinds: Kind[][] } {
    const board: Board = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
    const kinds = normalKinds(8, 8);
    for (const s of stones) {
        board[s.r][s.c] = s.color;
        kinds[s.r][s.c] = s.kind;
    }
    return { board, kinds };
}

/** Every special stone on a Round's board, in board order. */
const specials = (round: Round) =>
    round.kinds.flatMap((row, r) =>
        row.flatMap((kind, c) => (kind === 'normal' ? [] : [{ r, c, color: round.board[r][c], kind }])),
    );

describe('Round carrying special stones into the next stage (docs/spec/special-gems.md "次の面への持ち越し")', () => {
    it('keeps carried special stones on the same cells, with the same colours and kinds', () => {
        const carry = carriedBoard([
            { r: 0, c: 0, color: 3, kind: 'lineRow' },
            { r: 4, c: 6, color: 1, kind: 'bomb' },
            { r: 7, c: 2, color: RAINBOW, kind: 'rainbow' },
        ]);
        const round = new Round(seeded(1), { index: 1, score: 1200, carry });
        expect(findMatches(round.board)).toEqual([]);
        expect(round.board[0][0]).toBe(3);
        expect(round.kinds[0][0]).toBe('lineRow');
        expect(round.board[4][6]).toBe(1);
        expect(round.kinds[4][6]).toBe('bomb');
        expect(round.board[7][2]).toBe(RAINBOW);
        expect(round.kinds[7][2]).toBe('rainbow');
        expect(round.score).toBe(1200);
        expect(round.stageNumber).toBe(2);
    });

    it('moves one cause stone near when carried stones alone make a match: no match and the same count', () => {
        const carry = carriedBoard([
            { r: 2, c: 1, color: 4, kind: 'lineRow' },
            { r: 2, c: 2, color: 4, kind: 'lineCol' },
            { r: 2, c: 3, color: 4, kind: 'bomb' },
        ]);
        const round = new Round(seeded(5), { index: 0, carry });
        expect(findMatches(round.board)).toEqual([]);
        const kept = specials(round);
        expect(kept).toHaveLength(3);
        expect(kept.map((s) => s.kind).sort()).toEqual(['bomb', 'lineCol', 'lineRow']);
        expect(kept.every((s) => s.color === 4)).toBe(true);
    });

    it('starts every stage, slide stages included, with no match and a move when stones carry over', () => {
        for (const [index] of STAGES.entries()) {
            for (const seed of [1, 2, 3]) {
                const carry = carriedBoard([
                    { r: 0, c: 0, color: 5, kind: 'lineRow' },
                    { r: 0, c: 1, color: 5, kind: 'bomb' },
                    { r: 0, c: 2, color: 5, kind: 'lineCol' },
                    { r: 5, c: 4, color: 2, kind: 'lineCol' },
                ]);
                const round = new Round(seeded(seed), { index, carry });
                expect(findMatches(round.board)).toEqual([]);
                expect(specials(round)).toHaveLength(4);
                expect(hasMove(round.board, round.partners, round.isSlide)).toBe(true);
                if (round.isSlide) expect(findSlideHint(round.board, round.kinds)).not.toBeNull();
                else expect(findHint(round.board, round.kinds, round.partners)).not.toBeNull();
            }
        }
    }, 60000);

    it('builds a new play without special stones and leaves an empty carry to the old board draws', () => {
        const plain = new Round(seeded(7));
        expect(specials(plain)).toEqual([]);
        const same = new Round(seeded(7), { carry: carriedBoard([]) });
        expect(same.board).toEqual(plain.board);
        expect(specials(same)).toEqual([]);
    });
});
