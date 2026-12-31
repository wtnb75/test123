// The text record of a game (docs/spec/kifu.md): written from a list of moves, and read back by replaying it.
import { MOVE_LIMIT, STONE_STOCK } from '../params';
import type { Piece } from './board';
import type { GameMode } from './mode';
import { allMoves, type Move } from './moves';
import { resign } from './resign';
import { applyMove, type GameState, newGame, type Outcome } from './rules';

export const KIFU_VERSION = 1;

/** The numbers a record is replayed with (they are written in its header). */
export interface KifuConfig {
    stoneStock: number;
    moveLimit: number;
}

export const DEFAULT_KIFU_CONFIG: KifuConfig = { stoneStock: STONE_STOCK, moveLimit: MOVE_LIMIT };

const FILES = '１２３４５６７８９';
const RANKS = '一二三四五六七八九';

const NAMES: Record<string, string> = { K: '玉', R: '飛', B: '角', G: '金', S: '銀', N: '桂', L: '香', P: '歩' };
const PROMOTED_NAMES: Record<string, string> = { R: '龍', B: '馬', S: '成銀', N: '成桂', L: '成香', P: 'と' };

/** The name of a piece as written before it moves. */
export const pieceName = (piece: Piece): string => (piece.promoted ? PROMOTED_NAMES[piece.kind] : NAMES[piece.kind]);

const square = (x: number, y: number): string => `${FILES[8 - x]}${RANKS[y]}`;

/** Writes one move; `piece` is the moving piece before the move (null for a stone). */
function moveText(move: Move, piece: Piece | null): string {
    const to = square(move.to.x, move.to.y);
    if (!move.from || !piece) return `${to}石打`;
    return `${to}${pieceName(piece)}${move.promote ? '成' : ''}(${9 - move.from.x}${move.from.y + 1})`;
}

const winnerLine = (outcome: Outcome, plies: number): string =>
    `まで${plies}手で${outcome.winner === 'draw' ? '引き分け' : outcome.winner === 0 ? '先手の勝ち' : '後手の勝ち'}`;

/** The player names written in the header: the CPU game, or the two marks of a hotseat game. */
const PLAYER_NAMES: Record<GameMode, { sente: string; gote: string }> = {
    cpu: { sente: 'あなた', gote: 'CPU' },
    hotseat: { sente: '▲', gote: '△' },
};

/** The text record of `moves`, played from the opening with `config`. The moves must be legal. */
export function formatKifu(
    moves: readonly Move[],
    config: KifuConfig = DEFAULT_KIFU_CONFIG,
    mode: GameMode = 'cpu',
    resigned = false,
): string {
    const players = PLAYER_NAMES[mode];
    const lines = [
        `# shogello棋譜 v${KIFU_VERSION}`,
        `# 持ち石：${config.stoneStock}\u3000手数上限：${config.moveLimit}`,
        '手合割：平手',
        `先手：${players.sente}`,
        `後手：${players.gote}`,
        '手数----指手---------',
    ];
    let state = newGame(config.stoneStock, config.moveLimit);
    moves.forEach((move, i) => {
        const piece = move.from ? state.board[move.from.y][move.from.x] : null;
        lines.push(`${String(i + 1).padStart(4)} ${moveText(move, piece)}`);
        state = applyMove(state, move).state;
    });
    if (resigned && !state.outcome) {
        lines.push(`${String(state.plies + 1).padStart(4)} 投了`);
        lines.push(winnerLine(resign(state).outcome!, state.plies));
    } else if (state.outcome) {
        lines.push(winnerLine(state.outcome, state.plies));
    }
    return lines.join('\n');
}

/** Why a record was rejected, and where. */
export interface KifuError {
    kind: 'version' | 'header' | 'syntax' | 'name' | 'illegal' | 'after-end';
    /** 1-based line number in the text. */
    line: number;
    /** 1-based move number when the line is a move, otherwise null. */
    ply: number | null;
    message: string;
}

export type KifuResult =
    | { ok: true; moves: Move[]; state: GameState; config: KifuConfig }
    | { ok: false; error: KifuError };

/** Header lines that carry nothing the replay needs. */
const IGNORED_LINE = /^(手合割|先手|後手|手数-)/;
const MOVE_MARK = /^[▲△▽☗☖]\s*/;
const MOVE_LINE =
    /^([1-9])([一二三四五六七八九1-9])(?:(石)打|(成銀|成桂|成香|[玉王飛龍竜角馬金銀桂香歩と])(不成|成)?\(([1-9])([1-9])\))$/;

const KANJI_RANK = new Map([...RANKS].map((c, i) => [c, i]));
// Alternative spellings of a name, mapped to the one that is written.
const ALIASES: Record<string, string> = { 王: '玉', 竜: '龍' };

const fail = (kind: KifuError['kind'], line: number, ply: number | null, message: string): KifuResult => ({
    ok: false,
    error: { kind, line, ply, message },
});

/** One move line (already normalized, without the mark and the number) as a request for a move. */
interface Parsed {
    to: { x: number; y: number };
    /** null for a stone. */
    from: { x: number; y: number } | null;
    name: string;
    promote: boolean;
}

function parseMove(body: string): Parsed | null {
    const m = MOVE_LINE.exec(body);
    if (!m) return null;
    const rank = (c: string): number => KANJI_RANK.get(c) ?? Number(c) - 1;
    const to = { x: 9 - Number(m[1]), y: rank(m[2]) };
    if (m[3]) return { to, from: null, name: '石', promote: false };
    return { to, from: { x: 9 - Number(m[6]), y: Number(m[7]) - 1 }, name: ALIASES[m[4]] ?? m[4], promote: m[5] === '成' };
}

const sameCell = (a: { x: number; y: number }, b: { x: number; y: number } | null): boolean => b !== null && a.x === b.x && a.y === b.y;

/** Reads a text record: replays it from the opening and returns the moves and the state it ends in, or why not. */
export function parseKifu(text: string): KifuResult {
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const header = readHeader(lines);
    if ('error' in header) return fail(header.kind, header.line, null, header.error);
    const { config } = header;
    let state = newGame(config.stoneStock, config.moveLimit);
    const moves: Move[] = [];
    for (let i = 0; i < lines.length; i++) {
        const line = i + 1;
        const norm = lines[i].normalize('NFKC').trim();
        if (norm === '' || norm.startsWith('#') || norm.startsWith('まで') || IGNORED_LINE.test(norm)) continue;
        const ply = moves.length + 1;
        const body = norm.replace(MOVE_MARK, '').replace(/^\d+\s+/, '').replace(MOVE_MARK, '');
        if (body === '投了') {
            if (state.outcome) return fail('after-end', line, ply, `${ply}手目: 終局した後の手です`);
            state = resign(state);
            continue;
        }
        const parsed = parseMove(body);
        if (!parsed) return fail('syntax', line, null, `${line}行目: 解釈できない行です: ${lines[i].trim()}`);
        if (state.outcome) return fail('after-end', line, ply, `${ply}手目: 終局した後の手です`);
        const found = findMove(state, parsed);
        if ('error' in found) return fail(found.kind, line, ply, `${ply}手目: ${found.error}`);
        moves.push(found.move);
        state = applyMove(state, found.move).state;
    }
    return { ok: true, moves, state, config };
}

type HeaderResult = { config: KifuConfig } | { kind: 'version' | 'header'; line: number; error: string };

/** The number after `label:` in a header line; null when the label is absent, NaN when it has no usable number. */
function headerNumber(norm: string, label: string): number | null {
    const m = new RegExp(`${label}:(\\S*)`).exec(norm);
    if (!m) return null;
    return /^\d+$/.test(m[1]) ? Number(m[1]) : NaN;
}

/** Checks the `#` header lines (the version, the numbers); a record without them takes the defaults. */
function readHeader(lines: string[]): HeaderResult {
    const config = { ...DEFAULT_KIFU_CONFIG };
    for (let i = 0; i < lines.length; i++) {
        const norm = lines[i].normalize('NFKC').trim();
        if (!norm.startsWith('#')) continue;
        const line = i + 1;
        const version = /shogello棋譜\s*v(\S+)/.exec(norm);
        if (version && version[1] !== String(KIFU_VERSION)) {
            return { kind: 'version', line, error: `対応していない版です: v${version[1]}` };
        }
        const stock = headerNumber(norm, '持ち石');
        if (stock !== null) {
            if (Number.isNaN(stock)) return { kind: 'header', line, error: '持ち石が数ではありません' };
            config.stoneStock = stock;
        }
        const limit = headerNumber(norm, '手数上限');
        if (limit !== null) {
            if (Number.isNaN(limit) || limit < 1) return { kind: 'header', line, error: '手数上限が 1 以上の数ではありません' };
            config.moveLimit = limit;
        }
    }
    return { config };
}

/** The legal move that `parsed` asks for, or why there is none. */
function findMove(state: GameState, parsed: Parsed): { move: Move } | { kind: 'name' | 'illegal'; error: string } {
    if (parsed.from) {
        const piece = state.board[parsed.from.y][parsed.from.x];
        if (!piece || piece.owner !== state.turn) return { kind: 'name', error: '元のマスに、手番の側の駒がありません' };
        if (pieceName(piece) !== parsed.name) {
            return { kind: 'name', error: `駒の名前が合いません（元のマスは ${pieceName(piece)}、棋譜は ${parsed.name}）` };
        }
    }
    const legal = allMoves(state.board, state.turn, state.stock[state.turn]).find(
        (m) =>
            sameCell(m.to, parsed.to) &&
            m.promote === parsed.promote &&
            (parsed.from ? sameCell(parsed.from, m.from) : m.from === null),
    );
    return legal ? { move: legal } : { kind: 'illegal', error: '反則の手です' };
}
