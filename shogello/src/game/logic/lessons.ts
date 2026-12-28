// Practice lessons (docs/spec/lessons.md): three one-move puzzles chosen from the Title.
import { BOARD_SIZE } from '../params';
import { type Board, type Cell, type Kind, type Owner, opponent, type Piece } from './board';
import { allMoves, type Move } from './moves';
import { applyMove, type GameState } from './rules';

export type LessonId = 'flip' | 'stone' | 'guard';

/** `none` before an answer, `wrong` after a wrong move, `right` after the correct one. */
export type LessonFeedback = 'none' | 'wrong' | 'right';

/** `asking` until the correct move is played; `correct` freezes the board on the answer. */
export type LessonStatus = 'asking' | 'correct';

export interface Lesson {
    id: LessonId;
    /** The lesson's name for the menu button and the header. */
    title: string;
    /** One line under the menu button. */
    blurb: string;
    /** What to do, shown above the board. */
    prompt: string;
    /** The starting position (the player to move, no outcome). */
    state: GameState;
}

/** One attempt at a lesson: the position shown, whether it is solved, and the last feedback. */
export interface LessonSession {
    id: LessonId;
    state: GameState;
    status: LessonStatus;
    feedback: LessonFeedback;
}

type Placement = readonly [kind: Kind, owner: Owner, x: number, y: number];

const LESSON_MOVE_LIMIT = 100;

function position(pieces: readonly Placement[], stock: readonly [number, number]): GameState {
    const board: Board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
    for (const [kind, owner, x, y] of pieces) board[y][x] = { kind, promoted: false, owner };
    return { board, stock: [stock[0], stock[1]], turn: 0, plies: 0, moveLimit: LESSON_MOVE_LIMIT, outcome: null };
}

/** The three lessons, in the order of the menu. */
export const LESSONS: readonly Lesson[] = [
    {
        id: 'flip',
        title: '寝返りの作り方',
        blurb: '挟んで相手の駒を寝返らせよう',
        prompt: '相手の駒を挟んで寝返らせよう',
        // Moving the pawn to (4,5) sandwiches the CPU pawn at (4,4) against the gold at (4,3).
        state: position(
            [
                ['K', 0, 4, 8],
                ['P', 0, 4, 6],
                ['G', 0, 4, 3],
                ['K', 1, 4, 0],
                ['P', 1, 4, 4],
            ],
            [0, 0],
        ),
    },
    {
        id: 'stone',
        title: '石の打ちどころ',
        blurb: '石を打ってまとめて寝返らせよう',
        prompt: '石を打って相手の駒を寝返らせよう',
        // Dropping at (4,4) flips both CPU pawns at (4,5) and (4,6) against the gold at (4,7).
        state: position(
            [
                ['K', 0, 0, 8],
                ['G', 0, 4, 7],
                ['K', 1, 0, 0],
                ['P', 1, 4, 6],
                ['P', 1, 4, 5],
            ],
            [1, 0],
        ),
    },
    {
        id: 'guard',
        title: '王の守り',
        blurb: '相手の狙いから王を守ろう',
        prompt: '飛車の狙いから王を守ろう',
        // The CPU rook on (4,0) aims down the open 4th file at the king on (4,8).
        state: position(
            [
                ['K', 0, 4, 8],
                ['S', 0, 3, 8],
                ['K', 1, 0, 0],
                ['R', 1, 4, 0],
            ],
            [0, 0],
        ),
    },
];

export const LESSON_IDS: readonly LessonId[] = LESSONS.map((l) => l.id);

export const findLesson = (id: LessonId): Lesson => LESSONS.find((l) => l.id === id)!;

/** Whether the lesson gives the player a stone in hand (only then does its action row show the stone button). */
export const lessonHasStone = (lesson: Lesson): boolean => lesson.state.stock[0] > 0;

/** Whether the opponent still has a move that wins from `state` (after the player's move). */
function kingSafe(state: GameState): boolean {
    if (state.outcome) return state.outcome.winner === 0;
    const enemy = opponent(0);
    return allMoves(state.board, enemy, state.stock[enemy]).every(
        (reply) => applyMove(state, reply).state.outcome?.winner !== enemy,
    );
}

function judge(lesson: Lesson, move: Move, after: GameState, flips: readonly Cell[]): boolean {
    switch (lesson.id) {
        case 'flip':
            return flips.length > 0;
        case 'stone':
            return move.from === null && flips.length > 0;
        case 'guard':
            return kingSafe(after);
    }
}

/** Whether `move` (a legal move of the lesson's starting position) is the right answer. */
export function isCorrectMove(lesson: Lesson, move: Move): boolean {
    const result = applyMove(lesson.state, move);
    return judge(lesson, move, result.state, result.flips);
}

export function startLesson(id: LessonId): LessonSession {
    return { id, state: findLesson(id).state, status: 'asking', feedback: 'none' };
}

/**
 * Judges `move` from the lesson's starting position. A wrong answer keeps the starting position so it can be
 * retried; the correct answer freezes the position after the move. A solved lesson ignores further moves.
 */
export function answerLesson(session: LessonSession, move: Move): LessonSession {
    if (session.status === 'correct') return session;
    const lesson = findLesson(session.id);
    const result = applyMove(lesson.state, move);
    if (!judge(lesson, move, result.state, result.flips)) {
        return { id: session.id, state: lesson.state, status: 'asking', feedback: 'wrong' };
    }
    return { id: session.id, state: result.state, status: 'correct', feedback: 'right' };
}

export function lessonFeedbackText(feedback: LessonFeedback): string {
    switch (feedback) {
        case 'right':
            return '正解！';
        case 'wrong':
            return '不正解。もう一度やってみよう';
        case 'none':
            return '';
    }
}
