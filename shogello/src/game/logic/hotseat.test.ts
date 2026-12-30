// Acceptance tests for the hotseat mode (docs/spec/hotseat.md): both sides play on one device, no CPU,
// and every display uses the ▲ / △ marks instead of "あなた" / "CPU".
import { describe, expect, it } from 'vitest';
import { BOARD_MARGIN, BUTTON_H, MOVE_LIMIT, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { flowAfter } from './flow';
import { IDLE, step, type View } from './interaction';
import { formatKifu, parseKifu } from './kifu';
import { titleLayout } from './layout';
import { dangerOverlay } from './danger';
import { endMessage, hudLines, reasonText, resultTexts, reviewLines, SENTE_MARK, GOTE_MARK, winnerText } from './messages';
import { hintEnabled, toggleHint, visibleHint, recommendMove } from './moveHint';
import { allMoves, type Move } from './moves';
import { createReview, stepBack } from './review';
import { applyMove, newGame, type Outcome } from './rules';

const HEIGHTS = [SCREEN_HEIGHT_MIN, 792, 900, 1000, SCREEN_HEIGHT_MAX];
const outcome = (winner: Outcome['winner'], reason: Outcome['reason']): Outcome => ({ winner, reason, kingCell: null });
const noOldNames = (texts: string[]) => {
    for (const t of texts) {
        expect(t).not.toContain('あなた');
        expect(t).not.toContain('CPU');
    }
};

describe('hotseat flow and input', () => {
    it('keeps both turns idle and never schedules a CPU move; the end still ends', () => {
        expect(flowAfter({ ...newGame(), turn: 0 }, 'hotseat')).toBe('idle');
        expect(flowAfter({ ...newGame(), turn: 1 }, 'hotseat')).toBe('idle');
        expect(flowAfter({ ...newGame(), turn: 1, outcome: outcome(0, 'king') }, 'hotseat')).toBe('ended');
        // The CPU game is unchanged.
        expect(flowAfter({ ...newGame(), turn: 1 })).toBe('cpu');
        expect(flowAfter({ ...newGame(), turn: 0 })).toBe('idle');
    });

    const viewOf = (s: ReturnType<typeof newGame>): View => ({
        board: s.board,
        stock: s.stock[s.turn],
        owner: s.turn,
    });

    it('lets the second player select and move a piece that captures, gaining a stone', () => {
        // Gote (owner 1, top) pawn moves down to y + 1 and takes the sente pawn in front of it.
        const s = stateFrom(boardFrom(rowsWith({ '4,2': 'k', '4,3': 'p', '4,4': 'P', '8,8': 'K' })), {
            turn: 1,
            stock: [5, 3],
        });
        const view = viewOf(s);
        const sel = step(IDLE, { kind: 'cell', cell: { x: 4, y: 3 } }, view);
        expect(sel.next.phase).toBe('selected');
        expect(sel.next.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,4']);
        const tap = step(sel.next, { kind: 'cell', cell: { x: 4, y: 4 } }, view);
        expect(tap.commit).toEqual({ from: { x: 4, y: 3 }, to: { x: 4, y: 4 }, promote: false });
        const after = applyMove(s, tap.commit!).state;
        expect(after.stock[1]).toBe(4);
        expect(after.stock[0]).toBe(5);
        expect(after.board[4][4]).toMatchObject({ kind: 'P', owner: 1 });
        expect(after.turn).toBe(0);
        expect(flowAfter(after, 'hotseat')).toBe('idle');
    });

    it('lets the second player drop a stone using their own stock', () => {
        // A gote stone at (4,2) closes the sente pawn at (4,1) against the gote king at (4,0).
        const s = stateFrom(boardFrom(rowsWith({ '4,0': 'k', '4,1': 'P', '4,3': 'g', '8,8': 'K' })), {
            turn: 1,
            stock: [0, 1],
        });
        const view = viewOf(s);
        const stone = step(IDLE, { kind: 'stone' }, view);
        expect(stone.next.phase).toBe('stone');
        expect(stone.next.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,2']);
        const drop = step(stone.next, { kind: 'cell', cell: { x: 4, y: 2 } }, view);
        expect(drop.commit).toEqual({ from: null, to: { x: 4, y: 2 }, promote: false });
        const after = applyMove(s, drop.commit!).state;
        expect(after.stock[1]).toBe(0);
        expect(after.board[1][4]).toMatchObject({ kind: 'P', owner: 1 });
    });

    it('offers the promotion choice to the second player and applies it', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,6': 's', '0,0': 'k', '8,8': 'K' })), { turn: 1, stock: [0, 0] });
        const view = viewOf(s);
        const sel = step(IDLE, { kind: 'cell', cell: { x: 4, y: 6 } }, view);
        const prompt = step(sel.next, { kind: 'cell', cell: { x: 4, y: 7 } }, view);
        expect(prompt.commit).toBeNull();
        expect(prompt.next.phase).toBe('promote');
        expect(prompt.next.pending.map((m) => m.promote).sort()).toEqual([false, true]);
        const chosen = step(prompt.next, { kind: 'choose', promote: true }, view);
        expect(chosen.commit).toEqual({ from: { x: 4, y: 6 }, to: { x: 4, y: 7 }, promote: true });
        const after = applyMove(s, chosen.commit!).state;
        expect(after.board[7][4]).toMatchObject({ kind: 'S', promoted: true, owner: 1 });
    });

    it('lets both sides play a whole game through the board interaction, ending in a result', () => {
        const rand = seeded(7);
        let state = newGame();
        const movers = new Set<number>();
        const played: Move[] = [];
        while (!state.outcome) {
            const view = viewOf(state);
            const legal = allMoves(state.board, state.turn, state.stock[state.turn]);
            expect(legal.length).toBeGreaterThan(0);
            // Pick a legal move the same way a player would: select or enter stone mode, then tap the destination.
            const move = legal[Math.floor(rand() * legal.length)];
            let ix = IDLE;
            if (move.from === null) {
                ix = step(ix, { kind: 'stone' }, view).next;
                expect(ix.phase).toBe('stone');
            } else {
                ix = step(ix, { kind: 'cell', cell: move.from }, view).next;
                expect(ix.phase).toBe('selected');
            }
            const tap = step(ix, { kind: 'cell', cell: move.to }, view);
            let commit = tap.commit;
            if (!commit) {
                expect(tap.next.phase).toBe('promote');
                commit = step(tap.next, { kind: 'choose', promote: move.promote }, view).commit;
            }
            expect(commit).toEqual(move);
            movers.add(state.turn);
            played.push(commit!);
            state = applyMove(state, commit!).state;
            expect(flowAfter(state, 'hotseat')).toBe(state.outcome ? 'ended' : 'idle');
        }
        expect(movers).toEqual(new Set([0, 1]));
        expect(state.plies).toBeGreaterThan(0);
        expect(state.plies).toBeLessThanOrEqual(MOVE_LIMIT);
        expect(played).toHaveLength(state.plies);
    });
});

describe('hotseat displays', () => {
    it('uses the ▲ / △ marks in every HUD line and highlights the side to move', () => {
        expect(hudLines(newGame(), 'hotseat')).toEqual({
            pieces: '▲ 20  vs  △ 20',
            turn: '0/100 手  ▲',
            turnHighlight: true,
            stones: '持ち石  ▲ 10 / △ 10',
        });
        const second = { ...newGame(), turn: 1 as const, plies: 37, stock: [4, 9] as [number, number] };
        expect(hudLines(second, 'hotseat')).toEqual({
            pieces: '▲ 20  vs  △ 20',
            turn: '37/100 手  △',
            turnHighlight: true,
            stones: '持ち石  ▲ 4 / △ 9',
        });
        const ended = { ...newGame(), plies: 100, outcome: outcome(0, 'limit') };
        const lines = hudLines(ended, 'hotseat');
        expect(lines.turn).toBe('100/100 手');
        expect(lines.turnHighlight).toBe(false);
        noOldNames([lines.pieces, lines.turn, lines.stones]);
    });

    it('names the winner with the marks, for a win, a loss and a draw', () => {
        expect(SENTE_MARK).toBe('▲');
        expect(GOTE_MARK).toBe('△');
        expect(winnerText(outcome(0, 'king'), 'hotseat')).toBe('▲の勝ち');
        expect(winnerText(outcome(1, 'taken'), 'hotseat')).toBe('△の勝ち');
        expect(winnerText(outcome('draw', 'limit'), 'hotseat')).toBe('引き分け');
        expect(endMessage(outcome(1, 'stuck'), 'hotseat')).toBe('△の勝ち');
        noOldNames([
            winnerText(outcome(0, 'king'), 'hotseat'),
            winnerText(outcome(1, 'king'), 'hotseat'),
            endMessage(outcome(1, 'stuck'), 'hotseat'),
        ]);
    });

    it('words every reason without あなた or CPU', () => {
        const reasons = [
            reasonText(outcome(0, 'king'), 5, 6, 'hotseat'),
            reasonText(outcome(1, 'king'), 5, 6, 'hotseat'),
            reasonText(outcome(0, 'taken'), 5, 6, 'hotseat'),
            reasonText(outcome(1, 'taken'), 5, 6, 'hotseat'),
            reasonText(outcome(0, 'stuck'), 5, 6, 'hotseat'),
            reasonText(outcome(1, 'stuck'), 5, 6, 'hotseat'),
            reasonText(outcome(0, 'limit'), 24, 20, 'hotseat'),
            reasonText(outcome('draw', 'limit'), 21, 21, 'hotseat'),
        ];
        expect(reasons).toEqual([
            '王を寝返らせた',
            '王を寝返らせた',
            '王を取った',
            '王を取った',
            '△ に動かせる駒がない',
            '▲ に動かせる駒がない',
            '手数制限（▲ 24 対 △ 20）',
            '手数制限（▲ 21 対 △ 21）',
        ]);
        noOldNames(reasons);
    });

    it('hides the CPU strength line and uses the marks on Result', () => {
        const board = boardFrom(rowsWith({ '0,0': 'K', '1,0': 'G', '2,0': 'P', '3,0': 'k', '4,0': 'g' }));
        const s = stateFrom(board, { plies: 64, outcome: outcome(0, 'limit') });
        const texts = resultTexts(s, 'normal', 'hotseat');
        expect(texts).toEqual({
            winner: '▲の勝ち',
            level: '',
            reason: '手数制限（▲ 3 対 △ 2）',
            counts: '▲ 3 / △ 2',
            plies: '64 手',
        });
        noOldNames([texts.winner, texts.level, texts.reason, texts.counts, texts.plies]);
        for (const end of [outcome(0, 'king'), outcome(1, 'taken'), outcome('draw', 'limit')]) {
            for (const level of ['weak', 'normal', 'strong'] as const) {
                const t = resultTexts(stateFrom(board, { plies: 12, outcome: end }), level, 'hotseat');
                expect(t.level).toBe('');
                noOldNames([t.winner, t.reason, t.counts]);
            }
        }
    });

    it('uses the marks in the Review status line and highlights it on both sides’ turns', () => {
        const opening: Move = { from: { x: 2, y: 6 }, to: { x: 2, y: 5 }, promote: false };
        const atStart = reviewLines(createReview([]), 'hotseat');
        expect(atStart).toEqual({
            progress: '0 手目 / 本譜 0 手',
            progressHighlight: false,
            status: '▲の番\u3000持ち石 ▲ 10 / △ 10',
            statusHighlight: true,
        });
        const afterOne = reviewLines(createReview([opening]), 'hotseat');
        expect(afterOne.status).toBe('△の番\u3000持ち石 ▲ 10 / △ 10');
        expect(afterOne.statusHighlight).toBe(true);
        const back = reviewLines(stepBack(createReview([opening])), 'hotseat');
        expect(back.status).toBe('▲の番\u3000持ち石 ▲ 10 / △ 10');
        const board = boardFrom(rowsWith({ '4,0': 'k', '4,1': 'R', '8,8': 'K' }));
        const ended = stateFrom(board, { plies: 11, outcome: outcome(0, 'taken') });
        const doneLines = reviewLines({ ...createReview([], ended), state: ended }, 'hotseat');
        expect(doneLines.status).toContain('▲の勝ち');
        noOldNames([atStart.status, afterOne.status, back.status, doneLines.status]);
    });

    it('writes hotseat player names in the kifu and reads it back', () => {
        const opening: Move[] = [
            { from: { x: 2, y: 6 }, to: { x: 2, y: 5 }, promote: false },
            { from: { x: 6, y: 2 }, to: { x: 6, y: 3 }, promote: false },
        ];
        const kifu = formatKifu(opening, undefined, 'hotseat');
        const lines = kifu.split('\n');
        expect(lines[0]).toBe('# shogello棋譜 v1');
        expect(lines[3]).toBe('先手：▲');
        expect(lines[4]).toBe('後手：△');
        expect(lines[5]).toBe('手数----指手---------');
        expect(lines[6]).toBe('   1 ７六歩(77)');
        noOldNames([kifu]);
        // The CPU game keeps its names.
        expect(formatKifu(opening).split('\n').slice(3, 5)).toEqual(['先手：あなた', '後手：CPU']);
        const parsed = parseKifu(kifu);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parsed.moves).toEqual(opening);
    });

    it('keeps a whole random hotseat game free of あなた and CPU in HUD, Result, Review and kifu', () => {
        const rand = seeded(3);
        let state = newGame();
        const played: Move[] = [];
        const texts: string[] = [];
        while (!state.outcome) {
            const legal = allMoves(state.board, state.turn, state.stock[state.turn]);
            const move = legal[Math.floor(rand() * legal.length)];
            state = applyMove(state, move).state;
            played.push(move);
            const hud = hudLines(state, 'hotseat');
            texts.push(hud.pieces, hud.turn, hud.stones);
        }
        const winner = endMessage(state.outcome, 'hotseat');
        const result = resultTexts(state, 'weak', 'hotseat');
        texts.push(winner, result.winner, result.level, result.reason, result.counts, result.plies);
        let review = createReview(played);
        for (let i = 0; i <= played.length; i++) {
            const lines = reviewLines(review, 'hotseat');
            texts.push(lines.status);
            review = stepBack(review);
        }
        const kifu = formatKifu(played, undefined, 'hotseat');
        texts.push(kifu);
        expect(played.length).toBeGreaterThan(10);
        noOldNames(texts);
        expect(parseKifu(kifu).ok).toBe(true);
    });
});

describe('hotseat hints and danger marks', () => {
    it('accepts the hint on the second player’s turn in hotseat, but not on the CPU turn in a CPU game', () => {
        const turn1 = { ...newGame(), turn: 1 as const };
        expect(hintEnabled(turn1, IDLE)).toBe(false);
        expect(hintEnabled(turn1, IDLE, 'hotseat')).toBe(true);
        const move = recommendMove(turn1);
        expect(move).not.toBeNull();
        expect(visibleHint(move, turn1, IDLE)).toBeNull();
        expect(visibleHint(move, turn1, IDLE, 'hotseat')).toEqual(move);
        expect(toggleHint(null, turn1, IDLE)).toBeNull();
        expect(toggleHint(null, turn1, IDLE, 'hotseat')).toEqual(move);
        expect(toggleHint(move, turn1, IDLE, 'hotseat')).toBeNull();
    });

    it('shows danger marks on the second player’s turn in hotseat only', () => {
        // The sente pawn at (4,1) can take the gote king at (4,0).
        const s = stateFrom(boardFrom(rowsWith({ '4,0': 'k', '4,1': 'P', '8,8': 'K' })), {
            turn: 1,
            stock: [0, 0],
        });
        expect(dangerOverlay(s, IDLE, true)).toEqual({ cells: [], destinations: [] });
        expect(dangerOverlay(s, IDLE, true, 'hotseat')).toEqual({
            cells: [{ cell: { x: 4, y: 0 }, king: true }],
            destinations: [],
        });
        expect(dangerOverlay(s, IDLE, false, 'hotseat')).toEqual({ cells: [], destinations: [] });
    });
});

describe('hotseat Title layout', () => {
    it('puts the two mode buttons above the strength row, 16px apart, across the board width', () => {
        for (const h of HEIGHTS) {
            const t = titleLayout(h);
            expect(t.modeCpu.y).toBe(h - 322);
            expect(t.modeCpu.y + t.modeCpu.h).toBe(h - 258);
            expect(t.weak.y - (t.modeCpu.y + t.modeCpu.h)).toBe(16);
            expect(t.modeCpu.h).toBe(BUTTON_H);
            expect(t.modeHotseat.h).toBe(BUTTON_H);
            expect(t.modeCpu.x).toBe(BOARD_MARGIN);
            expect(t.modeHotseat.x).toBe(t.modeCpu.x + t.modeCpu.w + 8);
            expect(t.modeHotseat.x + t.modeHotseat.w).toBe(t.button.x + t.button.w);
            // The fourth help line ends above the mode row.
            const helpBottom = Math.round(h * 0.38) + 3 * 34 + 17;
            expect(helpBottom).toBeLessThan(t.modeCpu.y);
            expect(t.modeCpu.y).toBeGreaterThan(t.nameY);
        }
    });

    it('makes both mode buttons at least 44px on screen at 375px and keeps the labels on one line', () => {
        const scale = 375 / SCREEN_WIDTH;
        const t = titleLayout(792);
        const widthOf = (text: string) =>
            [...text].reduce((sum, ch) => sum + (/[0-9 ]/.test(ch) ? 0.55 : 1) * 24, 0);
        for (const b of [t.modeCpu, t.modeHotseat]) {
            expect(b.w * scale).toBeGreaterThanOrEqual(44);
            expect(b.h * scale).toBeGreaterThanOrEqual(44);
            expect(widthOf('二人で対戦')).toBeLessThanOrEqual(b.w - 8);
        }
        expect(widthOf('CPU と対戦')).toBeLessThanOrEqual(t.modeCpu.w - 8);
        // The mode row sits just above the bottom third on a 375px-wide phone; the strength row stays inside it.
        expect(t.weak.y).toBeGreaterThanOrEqual((792 * 2) / 3);
    });
});
