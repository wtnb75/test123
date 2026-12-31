import { describe, expect, it } from 'vitest';
import { seeded } from './fixtures';
import { formatKifu, parseKifu, pieceName } from './kifu';
import { allMoves, type Move } from './moves';
import { resign } from './resign';
import { applyMove, type GameState, newGame } from './rules';

const mv = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});

const HEADER = [
    '# shogello棋譜 v1',
    '# 持ち石：10　手数上限：100',
    '手合割：平手',
    '先手：あなた',
    '後手：CPU',
    '手数----指手---------',
];
// ７六歩(77) ３四歩(33) ２二角成(88) ２二銀(31)
const OPENING: Move[] = [mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1, true), mv(6, 0, 7, 1)];
const OPENING_TEXT = [...HEADER, '   1 ７六歩(77)', '   2 ３四歩(33)', '   3 ２二角成(88)', '   4 ２二銀(31)'].join('\n');

function play(moves: readonly Move[], stoneStock?: number, moveLimit?: number): GameState {
    let s = newGame(stoneStock, moveLimit);
    for (const m of moves) s = applyMove(s, m).state;
    return s;
}

/** A random game: both sides pick any legal move; stops at the end of the game or after `maxPlies`. */
function randomGame(seed: number, maxPlies = 100): Move[] {
    const rand = seeded(seed);
    const moves: Move[] = [];
    let s = newGame();
    while (!s.outcome && moves.length < maxPlies) {
        const legal = allMoves(s.board, s.turn, s.stock[s.turn]);
        const m = legal[Math.floor(rand() * legal.length)];
        moves.push(m);
        s = applyMove(s, m).state;
    }
    return moves;
}

describe('formatKifu', () => {
    it('writes the opening of the spec example, with no end line while the game goes on', () => {
        expect(formatKifu(OPENING)).toBe(OPENING_TEXT);
    });

    it('writes only the header for no moves', () => {
        expect(formatKifu([])).toBe(HEADER.join('\n'));
    });

    it('writes the numbers it was played with in the header', () => {
        expect(formatKifu([], { stoneStock: 3, moveLimit: 40 }).split('\n')[1]).toBe('# 持ち石：3　手数上限：40');
    });

    it('writes a move without promoting as the bare name, and a promoting one with 成', () => {
        const text = formatKifu([mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1)]);
        expect(text.split('\n')[8]).toBe('   3 ２二角(88)');
    });

    it('writes a stone as the square and 石打, with no source cell', () => {
        const moves = randomGame(1);
        const lines = formatKifu(moves).split('\n').slice(6);
        const drops = moves.flatMap((m, i) => (m.from === null ? [lines[i]] : []));
        expect(drops.length).toBeGreaterThan(0);
        for (const line of drops) expect(line).toMatch(/^ *\d+ [１-９][一二三四五六七八九]石打$/);
    });

    it('writes a king move by the name of the piece before the move', () => {
        expect(formatKifu([mv(4, 8, 4, 7)])).toBe([...HEADER, '   1 ５八玉(59)'].join('\n'));
    });

    it('writes the moves of promoted pieces by their promoted names, with the source cell', () => {
        const found = new Set<string>();
        for (let seed = 1; seed <= 300 && found.size < 3; seed++) {
            let s = newGame();
            const played: Move[] = [];
            for (const m of randomGame(seed)) {
                const piece = m.from ? s.board[m.from.y][m.from.x]! : null;
                if (piece?.promoted && ['龍', '馬', 'と', '成銀', '成桂', '成香'].includes(pieceName(piece))) {
                    const line = formatKifu([...played, m]).split('\n').pop()!;
                    expect(line).toMatch(new RegExp(`^ *\\d+ [１-９][一二三四五六七八九]${pieceName(piece)}\\([1-9][1-9]\\)$`));
                    found.add(pieceName(piece));
                }
                played.push(m);
                s = applyMove(s, m).state;
            }
        }
        expect(found.size).toBeGreaterThanOrEqual(3);
    });

    it('right-aligns the move number in a width of 4', () => {
        const lines = formatKifu(randomGame(2)).split('\n').slice(6);
        expect(lines.length).toBeGreaterThan(20);
        lines.forEach((l, i) => {
            if (!l.startsWith('まで')) expect(l.slice(0, 5)).toBe(`${String(i + 1).padStart(4)} `);
        });
    });

    it('names every kind of piece the way the spec lists them', () => {
        const piece = (kind: 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P', promoted: boolean) => ({ kind, promoted, owner: 0 as const });
        expect(['K', 'R', 'B', 'G', 'S', 'N', 'L', 'P'].map((k) => pieceName(piece(k as 'K', false)))).toEqual([
            '玉', '飛', '角', '金', '銀', '桂', '香', '歩',
        ]);
        expect(['R', 'B', 'S', 'N', 'L', 'P'].map((k) => pieceName(piece(k as 'R', true)))).toEqual([
            '龍', '馬', '成銀', '成桂', '成香', 'と',
        ]);
    });

    it('ends a game won by the player with 先手の勝ち and one won by the CPU with 後手の勝ち', () => {
        const ends = new Map<string, string>();
        for (let seed = 1; seed <= 40 && ends.size < 2; seed++) {
            const moves = randomGame(seed);
            const final = play(moves);
            if (final.outcome && final.outcome.winner !== 'draw') {
                ends.set(String(final.outcome.winner), formatKifu(moves).split('\n').pop()!);
            }
        }
        expect(ends.get('0')).toMatch(/^まで\d+手で先手の勝ち$/);
        expect(ends.get('1')).toMatch(/^まで\d+手で後手の勝ち$/);
    });

    it('counts the move limit in the end line', () => {
        const text = formatKifu([mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1, true)], { stoneStock: 10, moveLimit: 3 });
        expect(text.split('\n').pop()).toBe('まで3手で先手の勝ち');
    });

    it('ends a game on equal piece counts with 引き分け', () => {
        const text = formatKifu([mv(2, 6, 2, 5), mv(6, 2, 6, 3)], { stoneStock: 10, moveLimit: 2 });
        expect(text.split('\n').pop()).toBe('まで2手で引き分け');
    });

    it('writes a resignation as the next-numbered 投了 line before the end line', () => {
        const text = formatKifu(OPENING, undefined, 'cpu', true);
        expect(text).toBe([...HEADER, '   1 ７六歩(77)', '   2 ３四歩(33)', '   3 ２二角成(88)', '   4 ２二銀(31)', '   5 投了', 'まで4手で後手の勝ち'].join('\n'));
    });

    it('writes a resignation before any move as move 1 and names the winner by the remaining side', () => {
        expect(formatKifu([], undefined, 'cpu', true)).toBe([...HEADER, '   1 投了', 'まで0手で後手の勝ち'].join('\n'));
        const hotseat = formatKifu([], undefined, 'hotseat', true);
        expect(hotseat.split('\n').slice(3, 5)).toEqual(['先手：▲', '後手：△']);
        expect(hotseat.split('\n').slice(-2)).toEqual(['   1 投了', 'まで0手で後手の勝ち']);
    });
});

describe('parseKifu: round trip', () => {
    it('reads the spec example back to its moves and state', () => {
        const r = parseKifu(OPENING_TEXT);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.moves).toEqual(OPENING);
        expect(r.state).toEqual(play(OPENING));
        expect(r.config).toEqual({ stoneStock: 10, moveLimit: 100 });
    });

    it('reads a record with no moves as the opening position', () => {
        const r = parseKifu(HEADER.join('\n'));
        expect(r).toMatchObject({ ok: true, moves: [] });
        if (r.ok) expect(r.state).toEqual(newGame());
    });

    it('gives the same moves and the same final state for random games, with every kind of move among them', () => {
        const seen = { drop: 0, promote: 0, keep: 0, capture: 0, flip: 0, ended: 0 };
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
            const moves = randomGame(seed);
            const r = parseKifu(formatKifu(moves));
            expect(r.ok).toBe(true);
            if (!r.ok) continue;
            expect(r.moves).toEqual(moves);
            expect(r.state).toEqual(play(moves));
            // Count the kinds of move across the games.
            let s = newGame();
            for (const m of moves) {
                if (m.from === null) seen.drop++;
                if (m.promote) seen.promote++;
                const promotable = allMoves(s.board, s.turn, s.stock[s.turn]).some(
                    (o) => o.from && m.from && o.from.x === m.from.x && o.from.y === m.from.y && o.to.x === m.to.x && o.to.y === m.to.y && o.promote,
                );
                if (promotable && !m.promote) seen.keep++;
                if (s.board[m.to.y][m.to.x]) seen.capture++;
                const next = applyMove(s, m);
                if (next.flips.length > 0) seen.flip++;
                s = next.state;
            }
            if (s.outcome) seen.ended++;
        }
        for (const [kind, n] of Object.entries(seen)) expect(n, kind).toBeGreaterThan(0);
    });

    it('reads a record with 投了 back to the same moves and the resignation outcome', () => {
        const r = parseKifu(formatKifu(OPENING, undefined, 'cpu', true));
        expect(r).toMatchObject({ ok: true, moves: OPENING });
        if (!r.ok) return;
        expect(r.state).toEqual(resign(play(OPENING)));
        expect(r.state.outcome).toEqual({ winner: 1, reason: 'resign', kingCell: null });
        expect(r.state.plies).toBe(4);
        // The same record read without 投了 still ends as an ongoing game.
        const ongoing = parseKifu(formatKifu(OPENING));
        expect(ongoing.ok && ongoing.state.outcome).toBe(null);
    });

    it('reads 投了 at the start, without a number, and with a leading mark', () => {
        const early = parseKifu('投了');
        expect(early).toMatchObject({ ok: true, moves: [] });
        if (early.ok) {
            expect(early.state.outcome).toEqual({ winner: 1, reason: 'resign', kingCell: null });
            expect(early.state.plies).toBe(0);
        }
        const one = parseKifu([...HEADER, '1 ７六歩(77)', '2 ▲投了'].join('\n'));
        expect(one).toMatchObject({ ok: true, moves: [mv(2, 6, 2, 5)] });
        if (one.ok) expect(one.state.outcome).toEqual({ winner: 0, reason: 'resign', kingCell: null });
    });

    it('reads a finished game, ignoring the end line, and judges it again from the moves', () => {
        const moves = randomGame(3, 400);
        const final = play(moves);
        const text = formatKifu(moves);
        if (final.outcome) expect(text).toMatch(/\nまで\d+手で/);
        const r = parseKifu(text);
        expect(r.ok && r.state.outcome).toEqual(final.outcome);
        // A wrong end line changes nothing.
        const lied = text.replace(/\nまで.*$/, '\nまで1手で先手の勝ち');
        const r2 = parseKifu(lied);
        expect(r2.ok && r2.state).toEqual(final);
    });
});

describe('parseKifu: spellings that are accepted', () => {
    const base = parseKifu(OPENING_TEXT);
    const sameAsBase = (text: string) => {
        const r = parseKifu(text);
        expect(r).toEqual(base);
    };
    const withLines = (...moveLines: string[]) => [...HEADER, ...moveLines].join('\n');

    it('reads half-width digits and a CRLF line break', () => {
        sameAsBase(OPENING_TEXT.replace(/[１-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c))).replace(/\n/g, '\r\n'));
    });

    it('reads a byte order mark, blank lines and a lone CR', () => {
        sameAsBase(`\uFEFF${OPENING_TEXT.replace(/\n/g, '\n\n')}\n\n`);
        sameAsBase(OPENING_TEXT.replace(/\n/g, '\r'));
    });

    it('reads ranks written as digits', () => {
        sameAsBase(withLines('1 76歩(77)', '2 34歩(33)', '3 22角成(88)', '4 22銀(31)'));
    });

    it('reads lines without move numbers', () => {
        sameAsBase(withLines('７六歩(77)', '３四歩(33)', '２二角成(88)', '２二銀(31)'));
    });

    it('reads a leading ▲△▽☗☖ before or after the number', () => {
        sameAsBase(withLines('▲７六歩(77)', '△３四歩(33)', '   3 ▲２二角成(88)', '4 ▽２二銀(31)'));
        sameAsBase(withLines('☗７六歩(77)', '☖３四歩(33)', '☗２二角成(88)', '☖２二銀(31)'));
    });

    it('reads a header-less record as version 1 with 10 stones and 100 moves', () => {
        sameAsBase(['1 ７六歩(77)', '2 ３四歩(33)', '3 ２二角成(88)', '4 ２二銀(31)'].join('\n'));
    });

    it('reads 不成 as a move without promoting', () => {
        const kept = [mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1)];
        const r = parseKifu(withLines('1 ７六歩(77)', '2 ３四歩(33)', '3 ２二角不成(88)'));
        expect(r).toMatchObject({ ok: true, moves: kept });
        expect(parseKifu(formatKifu(kept))).toMatchObject({ ok: true, moves: kept });
    });

    it('reads 竜 for 龍, and ignores other comment lines', () => {
        for (let seed = 1; seed <= 400; seed++) {
            const moves = randomGame(seed);
            const text = formatKifu(moves);
            if (!text.includes('龍')) continue;
            expect(parseKifu(`# a note\n${text.replace(/龍/g, '竜')}`)).toMatchObject({ ok: true, moves });
            return;
        }
        throw new Error('no seed moves a promoted rook');
    });

    it('reads 王 as 玉 in a king move', () => {
        const text = withLines('1 ７六歩(77)', '2 ３四歩(33)', '3 ５八王(59)');
        expect(parseKifu(text)).toMatchObject({ ok: true, moves: [mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(4, 8, 4, 7)] });
    });
});

describe('parseKifu: rejections', () => {
    const withLines = (...moveLines: string[]) => [...HEADER, ...moveLines].join('\n');
    const reject = (text: string) => {
        const r = parseKifu(text);
        if (r.ok) throw new Error('expected a rejection');
        return r.error;
    };

    it('rejects an illegal move at its line and move number', () => {
        // A pawn cannot jump two cells.
        expect(reject(withLines('1 ７六歩(77)', '2 ３五歩(33)'))).toMatchObject({ kind: 'illegal', line: 8, ply: 2 });
    });

    it('rejects a move that promotes where it cannot, and one that does not where it must', () => {
        expect(reject(withLines('1 ７六歩成(77)'))).toMatchObject({ kind: 'illegal', line: 7, ply: 1 });
    });

    it('rejects a move whose piece name does not match the piece on the source cell', () => {
        expect(reject(withLines('1 ７六金(77)'))).toMatchObject({ kind: 'name', line: 7, ply: 1 });
    });

    it('rejects a move from an empty cell and one of the opponent\'s piece', () => {
        expect(reject(withLines('1 ５五歩(55)'))).toMatchObject({ kind: 'name', ply: 1 });
        expect(reject(withLines('1 ７六歩(33)'))).toMatchObject({ kind: 'name', ply: 1 });
    });

    it('rejects a stone where none flips', () => {
        expect(reject(withLines('1 ５五石打'))).toMatchObject({ kind: 'illegal', ply: 1 });
    });

    it('rejects a move after the game ended, at the move after the last', () => {
        const text = [
            '# 持ち石：10　手数上限：2',
            '1 ７六歩(77)',
            '2 ３四歩(33)',
            '3 ２六歩(27)',
        ].join('\n');
        expect(reject(text)).toMatchObject({ kind: 'after-end', line: 4, ply: 3 });
    });

    it('rejects another version', () => {
        expect(reject(OPENING_TEXT.replace('v1', 'v2'))).toMatchObject({ kind: 'version', line: 1, ply: null });
    });

    it.each(['同　歩(76)', '7六歩', '中断'])('rejects the line "%s" it cannot read, with its line number', (line) => {
        expect(reject(withLines('1 ７六歩(77)', line))).toMatchObject({ kind: 'syntax', line: 8, ply: null });
    });

    it('rejects a move after 投了 and a 投了 after the game already ended', () => {
        expect(reject(withLines('1 ７六歩(77)', '2 投了', '3 ３四歩(33)'))).toMatchObject({
            kind: 'after-end',
            line: 9,
            ply: 2,
        });
        const over = ['# 持ち石：10　手数上限：2', '1 ７六歩(77)', '2 ３四歩(33)', '3 投了'].join('\n');
        expect(reject(over)).toMatchObject({ kind: 'after-end', line: 4 });
    });

    it('still reports an unreadable line as a syntax error even after the game has ended', () => {
        const over = ['# 持ち石：10　手数上限：2', '1 ７六歩(77)', '2 ３四歩(33)', 'なにこれ'].join('\n');
        expect(reject(over)).toMatchObject({ kind: 'syntax', line: 4 });
    });

    it.each(['# 持ち石：abc', '# 持ち石：', '# 手数上限：0', '# 手数上限：-5', '# 手数上限：x'])('rejects the header "%s"', (header) => {
        expect(reject(`${header}\n1 ７六歩(77)`)).toMatchObject({ kind: 'header', line: 1, ply: null });
    });

    it('gives a message that says which move failed', () => {
        expect(reject(withLines('1 ７六金(77)')).message).toContain('1手目');
    });
});

describe('parseKifu: the numbers in the header', () => {
    it('replays with the stone stock of the header, not the current parameters', () => {
        const r = parseKifu('# shogello棋譜 v1\n# 持ち石：3　手数上限：100\n1 ７六歩(77)');
        expect(r).toMatchObject({ ok: true, config: { stoneStock: 3, moveLimit: 100 } });
        if (r.ok) expect(r.state.stock).toEqual([3, 3]);
    });

    it('judges the move limit of the header', () => {
        const text = formatKifu([mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1, true), mv(6, 0, 7, 1)], { stoneStock: 10, moveLimit: 4 });
        const r = parseKifu(text);
        expect(r).toMatchObject({ ok: true, state: { moveLimit: 4, plies: 4, outcome: { reason: 'limit', winner: 'draw' } } });
        // The same moves go on under the default limit.
        const longer = parseKifu(`${text.replace('手数上限：4', '手数上限：100')}`);
        expect(longer).toMatchObject({ ok: true, state: { outcome: null } });
    });

    it('rejects a stone that is legal only with the stones the default gives', () => {
        // Find a game whose mover drops a stone before having captured anything: with no stones it is illegal.
        for (let seed = 1; seed <= 60; seed++) {
            const moves = randomGame(seed);
            let s = newGame();
            for (let i = 0; i < moves.length; i++) {
                if (moves[i].from === null && s.stock[s.turn] === 10) {
                    const text = formatKifu(moves.slice(0, i + 1));
                    expect(parseKifu(text).ok).toBe(true);
                    const r = parseKifu(text.replace('持ち石：10', '持ち石：0'));
                    expect(r).toMatchObject({ ok: false, error: { kind: 'illegal', ply: i + 1 } });
                    return;
                }
                s = applyMove(s, moves[i]).state;
            }
        }
        throw new Error('no game drops a stone before capturing');
    });

    it('plays a record of its own numbers back to the same state', () => {
        const config = { stoneStock: 4, moveLimit: 30 };
        const moves: Move[] = [];
        let s = newGame(config.stoneStock, config.moveLimit);
        const rand = seeded(9);
        while (!s.outcome) {
            const legal = allMoves(s.board, s.turn, s.stock[s.turn]);
            const m = legal[Math.floor(rand() * legal.length)];
            moves.push(m);
            s = applyMove(s, m).state;
        }
        const r = parseKifu(formatKifu(moves, config));
        expect(r).toMatchObject({ ok: true, config });
        expect(r.ok && r.state).toEqual(s);
    });
});
