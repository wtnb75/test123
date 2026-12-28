import { describe, expect, it, vi } from 'vitest';
import { boardFrom, rowsWith, stateFrom } from './fixtures';
import {
    answerLesson,
    findLesson,
    isCorrectMove,
    LESSON_IDS,
    LESSONS,
    type Lesson,
    lessonFeedbackText,
    lessonHasStone,
    startLesson,
} from './lessons';
import { allMoves, type Move } from './moves';
import { applyMove } from './rules';

const mv = (fx: number, fy: number, tx: number, ty: number): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote: false,
});
const drop = (x: number, y: number): Move => ({ from: null, to: { x, y }, promote: false });
const legalOf = (lesson: Lesson): Move[] => allMoves(lesson.state.board, 0, lesson.state.stock[0]);
const correctOf = (lesson: Lesson): Move[] => legalOf(lesson).filter((m) => isCorrectMove(lesson, m));
const keyOf = (m: Move): string =>
    `${m.from ? `${m.from.x},${m.from.y}` : 'drop'}-${m.to.x},${m.to.y}${m.promote ? '!' : ''}`;
const wrongOf = (lesson: Lesson): Move => legalOf(lesson).find((m) => !isCorrectMove(lesson, m))!;

describe('lessons', () => {
    it('has three lessons in Title order', () => {
        expect(LESSON_IDS).toEqual(['flip', 'stone', 'guard']);
        expect(LESSONS.map((l) => l.id)).toEqual(['flip', 'stone', 'guard']);
        for (const id of LESSON_IDS) expect(findLesson(id).id).toBe(id);
        expect(LESSONS.map((l) => l.title)).toEqual(['寝返りの作り方', '石の打ちどころ', '王の守り']);
    });

    it('starts every lesson with the player to move, no outcome, and no move that could promote', () => {
        for (const lesson of LESSONS) {
            expect(lesson.state.turn).toBe(0);
            expect(lesson.state.plies).toBe(0);
            expect(lesson.state.outcome).toBeNull();
            expect(lesson.state.moveLimit).toBe(100);
            const legal = legalOf(lesson);
            expect(legal.length).toBeGreaterThan(0);
            expect(legal.every((m) => !m.promote)).toBe(true);
            expect(new Set(legal.map(keyOf)).size).toBe(legal.length); // no promote / keep choice
        }
    });

    it('shows the stone button only where the player has stones', () => {
        expect(lessonHasStone(findLesson('flip'))).toBe(false);
        expect(lessonHasStone(findLesson('stone'))).toBe(true);
        expect(lessonHasStone(findLesson('guard'))).toBe(false);
    });
});

describe('isCorrectMove', () => {
    it('flip: only the pawn move that sandwiches a CPU pawn flips and is correct', () => {
        const lesson = findLesson('flip');
        const correct = correctOf(lesson);
        expect(correct.length).toBeGreaterThanOrEqual(1);
        expect(correct.map(keyOf)).toEqual(['4,6-4,5']);
    });

    it('stone: only the drop that flips both CPU pawns is correct (taking one pawn is not)', () => {
        const lesson = findLesson('stone');
        const correct = correctOf(lesson);
        expect(correct.length).toBeGreaterThanOrEqual(1);
        expect(correct.map(keyOf)).toEqual(['drop-4,4']);
        // The tempting capture of the pawn at (4,6) is a legal move that is not correct.
        expect(isCorrectMove(lesson, mv(4, 7, 4, 6))).toBe(false);
    });

    it('stone: a drop that flips nothing is not correct', () => {
        const lesson = findLesson('stone');
        expect(isCorrectMove(lesson, drop(0, 4))).toBe(false);
    });

    it('guard: moving the king off the file or blocking it with the silver is correct, staying on the file is not', () => {
        const lesson = findLesson('guard');
        const correct = correctOf(lesson);
        expect(correct.length).toBeGreaterThanOrEqual(1);
        expect(correct.map(keyOf).sort()).toEqual(['3,8-4,7', '4,8-3,7', '4,8-5,7', '4,8-5,8']);
        expect(isCorrectMove(lesson, mv(4, 8, 4, 7))).toBe(false);
        expect(isCorrectMove(lesson, mv(3, 8, 3, 7))).toBe(false);
        expect(isCorrectMove(lesson, mv(3, 8, 2, 7))).toBe(false);
    });

    it('guard: a move that wins at once is correct, and one that leaves the game lost is not', () => {
        const guard = findLesson('guard');
        const winning: Lesson = {
            ...guard,
            state: stateFrom(boardFrom(rowsWith({ '4,0': 'k', '4,8': 'R', '0,8': 'K' })), { stock: [0, 0] }),
        };
        expect(isCorrectMove(winning, mv(4, 8, 4, 0))).toBe(true);
        const lost: Lesson = {
            ...guard,
            state: stateFrom(boardFrom(rowsWith({ '0,0': 'k', '1,8': 'P', '8,8': 'K', '0,1': 'p', '1,1': 'p' })), {
                stock: [0, 0],
                moveLimit: 1,
            }),
        };
        expect(isCorrectMove(lost, mv(1, 8, 1, 7))).toBe(false);
    });
});

describe('answerLesson', () => {
    it('starts asking, with no feedback, at the lesson position', () => {
        for (const id of LESSON_IDS) {
            const s = startLesson(id);
            expect(s.id).toBe(id);
            expect(s.status).toBe('asking');
            expect(s.feedback).toBe('none');
            expect(s.state).toEqual(findLesson(id).state);
        }
    });

    it('shows a wrong move and returns to the same position so it can be retried', () => {
        for (const lesson of LESSONS) {
            const start = startLesson(lesson.id);
            const wrong = answerLesson(start, wrongOf(lesson));
            expect(wrong.status).toBe('asking');
            expect(wrong.feedback).toBe('wrong');
            expect(wrong.state).toEqual(lesson.state);
            const correct = correctOf(lesson)[0];
            const solved = answerLesson(wrong, correct);
            expect(solved.status).toBe('correct');
            expect(solved.feedback).toBe('right');
            expect(solved.state).toEqual(applyMove(lesson.state, correct).state);
        }
    });

    it('keeps the solved position once correct, and ignores any further move', () => {
        const lesson = findLesson('flip');
        const solved = answerLesson(startLesson('flip'), correctOf(lesson)[0]);
        expect(answerLesson(solved, wrongOf(lesson))).toBe(solved);
    });

    it('writes nothing to localStorage', () => {
        const setItem = vi.fn();
        const getItem = vi.fn();
        vi.stubGlobal('localStorage', { setItem, getItem });
        try {
            for (const lesson of LESSONS) {
                let s = startLesson(lesson.id);
                expect(setItem).not.toHaveBeenCalled();
                s = answerLesson(s, wrongOf(lesson));
                expect(setItem).not.toHaveBeenCalled();
                s = answerLesson(s, correctOf(lesson)[0]);
                expect(s.status).toBe('correct');
                expect(setItem).not.toHaveBeenCalled();
            }
            expect(getItem).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('lessonFeedbackText', () => {
    it('shows nothing before an answer, and the right or wrong message after one', () => {
        expect(lessonFeedbackText('none')).toBe('');
        expect(lessonFeedbackText('right')).toBe('正解！');
        expect(lessonFeedbackText('wrong')).toBe('不正解。もう一度やってみよう');
    });
});
