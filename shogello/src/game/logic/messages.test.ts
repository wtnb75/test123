import { describe, expect, it } from 'vitest';
import { boardFrom, rowsWith, stateFrom } from './fixtures';
import { endMessage, hudLines, reasonText, resultTexts, stoneButtonLabel, winnerText } from './messages';
import { newGame, type Outcome } from './rules';

const outcome = (winner: Outcome['winner'], reason: Outcome['reason']): Outcome => ({ winner, reason, kingCell: null });

describe('hudLines', () => {
    it('shows 20 vs 20 pieces, 0/100 moves, the player turn and 10 stones each at the start', () => {
        expect(hudLines(newGame())).toEqual({
            pieces: 'あなた 20  vs  CPU 20',
            turn: '0/100 手  あなたの番',
            turnHighlight: true,
            stones: '持ち石  あなた 10 / CPU 10',
        });
    });

    it('says it is the CPU turn and shows the move count and stock', () => {
        const s = { ...newGame(), turn: 1 as const, plies: 37, stock: [4, 9] as [number, number] };
        const lines = hudLines(s);
        expect(lines.turn).toBe('37/100 手  CPU の番');
        expect(lines.stones).toBe('持ち石  あなた 4 / CPU 9');
    });

    it('counts stones as pieces', () => {
        const s = stateFrom(boardFrom(rowsWith({ '0,0': 'O', '1,1': 'K', '2,2': 'o' })));
        expect(hudLines(s).pieces).toBe('あなた 2  vs  CPU 1');
    });

    it('highlights the turn line only on the player turn while the game goes on', () => {
        expect(hudLines(newGame()).turnHighlight).toBe(true);
        expect(hudLines({ ...newGame(), turn: 1 }).turnHighlight).toBe(false);
    });

    it('does not highlight the turn line after the game has ended, whoever was to move', () => {
        const outcome = { winner: 0 as const, reason: 'king' as const, kingCell: { x: 4, y: 0 } };
        expect(hudLines({ ...newGame(), turn: 0, outcome }).turnHighlight).toBe(false);
        expect(hudLines({ ...newGame(), turn: 1, outcome }).turnHighlight).toBe(false);
    });

    it('shows no turn label once the game has ended', () => {
        const s = { ...newGame(), plies: 100, outcome: outcome(0, 'limit') };
        expect(hudLines(s).turn).toBe('100/100 手');
    });
});

describe('stoneButtonLabel', () => {
    it('shows the stones in hand outside stone mode', () => {
        expect(stoneButtonLabel(10, false)).toBe('石を打つ（持ち石 10）');
        expect(stoneButtonLabel(0, false)).toBe('石を打つ（持ち石 0）');
    });

    it('asks to pick a cell in stone mode, whatever is in hand', () => {
        expect(stoneButtonLabel(10, true)).toBe('マスを選ぶ（取消可）');
        expect(stoneButtonLabel(0, true)).toBe('マスを選ぶ（取消可）');
    });
});

describe('winnerText and endMessage', () => {
    it('names the winner', () => {
        expect(winnerText(outcome(0, 'king'))).toBe('あなたの勝ち');
        expect(winnerText(outcome(1, 'king'))).toBe('CPU の勝ち');
        expect(winnerText(outcome('draw', 'limit'))).toBe('引き分け');
    });

    it('uses the same words for the message under the board', () => {
        expect(endMessage(outcome(1, 'stuck'))).toBe('CPU の勝ち');
    });
});

describe('reasonText', () => {
    it('words a king flip from the winner side', () => {
        expect(reasonText(outcome(0, 'king'), 5, 6)).toBe('王を寝返らせた');
        expect(reasonText(outcome(1, 'king'), 5, 6)).toBe('王を寝返らされた');
    });

    it('words a captured king from the winner side, apart from a flipped one', () => {
        expect(reasonText(outcome(0, 'taken'), 5, 6)).toBe('王を取った');
        expect(reasonText(outcome(1, 'taken'), 5, 6)).toBe('王を取られた');
    });

    it('words a stuck opponent from the winner side', () => {
        expect(reasonText(outcome(0, 'stuck'), 5, 6)).toBe('相手に動かせる駒がない');
        expect(reasonText(outcome(1, 'stuck'), 5, 6)).toBe('あなたに動かせる駒がない');
    });

    it('shows the counts for the move limit whoever wins, and for a draw', () => {
        expect(reasonText(outcome(0, 'limit'), 24, 20)).toBe('手数制限（24 対 20）');
        expect(reasonText(outcome(1, 'limit'), 18, 22)).toBe('手数制限（18 対 22）');
        expect(reasonText(outcome('draw', 'limit'), 21, 21)).toBe('手数制限（21 対 21）');
    });
});

describe('resultTexts', () => {
    it('gives the winner, the opponent CPU strength, the reason, the counts and the number of moves', () => {
        const board = boardFrom(rowsWith({ '0,0': 'K', '1,0': 'G', '2,0': 'P', '3,0': 'k', '4,0': 'g' }));
        const s = stateFrom(board, { plies: 64, outcome: outcome(0, 'limit') });
        expect(resultTexts(s, 'normal')).toEqual({
            winner: 'あなたの勝ち',
            level: '相手: CPU ふつう',
            reason: '手数制限（3 対 2）',
            counts: 'あなた 3 / CPU 2',
            plies: '64 手',
        });
    });

    it('names each CPU strength under the winner for a win, a loss and a draw', () => {
        const board = boardFrom(rowsWith({ '0,0': 'K', '3,0': 'k' }));
        const cases = [
            ['weak', 'よわい'],
            ['normal', 'ふつう'],
            ['strong', 'つよい'],
        ] as const;
        const ends = [outcome(0, 'king'), outcome(1, 'king'), outcome('draw', 'limit')];
        for (const [level, name] of cases) {
            for (const end of ends) {
                const s = stateFrom(board, { plies: 12, outcome: end });
                expect(resultTexts(s, level).level).toBe(`相手: CPU ${name}`);
            }
        }
    });
});
