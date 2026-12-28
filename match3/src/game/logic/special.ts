// Special stones (docs/spec/special-gems.md): which stones one clear removes, and which special stones it leaves.
// Pure: no Phaser, no time; the only randomness is the colour a caught colour stone sweeps (passed in as `rng`).
import { BOMB_RADIUS, COMBO_BOMB_RADIUS, LINE_MIN, MATCH_MIN, RAINBOW_MIN } from '../params';
import {
    RAINBOW,
    isComboPair,
    samePos,
    type Board,
    type Fall,
    type Kind,
    type Kinds,
    type Pos,
    type Rng,
} from './board';

/** A straight run of equal colours. `cells` are in board order (left to right, or top to bottom). */
export interface Run {
    dir: 'h' | 'v';
    color: number;
    cells: Pos[];
}

/** A special stone a clear leaves behind, at `r`, `c`. A colour stone has the colour `RAINBOW`. */
export interface Spawn extends Pos {
    color: number;
    kind: Kind;
}

/** One clear: the stones that vanish, the special stones left in place, and how many stones count for points. */
export interface ClearPlan {
    /** Stones removed from the board, in board order (top row first, left to right). */
    cleared: Pos[];
    spawned: Spawn[];
    /** Every stone of the clear, the ones that turn into special stones included. */
    count: number;
}

/**
 * The texture name of a stone: one per (colour, kind) that can occur. A colour stone has no colour, so every
 * colour of 'rainbow' maps to the same name.
 */
export function gemKey(color: number, kind: Kind): string {
    if (kind === 'rainbow') return 'gem.rainbow';
    return kind === 'normal' ? `gem${color}` : `gem${color}.${kind}`;
}

/** All horizontal runs (rows top to bottom, left to right), then all vertical runs (columns left to right). */
export function findRuns(board: Board): Run[] {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const runs: Run[] = [];
    const push = (dir: 'h' | 'v', color: number, cells: Pos[]) => {
        if (cells.length >= MATCH_MIN) runs.push({ dir, color, cells });
    };
    const colorAt = (r: number, c: number): number | null => {
        const v = board[r][c];
        return v !== null && v >= 0 ? v : null;
    };
    for (let r = 0; r < rows; r++) {
        let cells: Pos[] = [];
        let color: number | null = null;
        for (let c = 0; c <= cols; c++) {
            const here = c < cols ? colorAt(r, c) : null;
            if (here !== null && here === color) {
                cells.push({ r, c });
                continue;
            }
            if (color !== null) push('h', color, cells);
            color = here;
            cells = here === null ? [] : [{ r, c }];
        }
    }
    for (let c = 0; c < cols; c++) {
        let cells: Pos[] = [];
        let color: number | null = null;
        for (let r = 0; r <= rows; r++) {
            const here = r < rows ? colorAt(r, c) : null;
            if (here !== null && here === color) {
                cells.push({ r, c });
                continue;
            }
            if (color !== null) push('v', color, cells);
            color = here;
            cells = here === null ? [] : [{ r, c }];
        }
    }
    return runs;
}

/** Runs that share a stone belong to one group. Groups and the runs in them keep the order of `runs`. */
function groupRuns(runs: Run[], cols: number): Run[][] {
    const parent = new Map<number, number>();
    const find = (x: number): number => {
        let root = x;
        while (parent.get(root) !== root) root = parent.get(root) as number;
        return root;
    };
    const key = (p: Pos) => p.r * cols + p.c;
    for (const run of runs) for (const p of run.cells) if (!parent.has(key(p))) parent.set(key(p), key(p));
    for (const run of runs) {
        const head = find(key(run.cells[0]));
        for (const p of run.cells) parent.set(find(key(p)), head);
    }
    const groups = new Map<number, Run[]>();
    for (const run of runs) {
        const root = find(key(run.cells[0]));
        groups.set(root, [...(groups.get(root) ?? []), run]);
    }
    return [...groups.values()];
}

const has = (cells: Pos[], p: Pos): boolean => cells.some((q) => samePos(q, p));

/** Whether `run` has a stone on both sides of `p` (i.e. `p` is in the run and is not one of its ends). */
const isInner = (run: Run, p: Pos): boolean =>
    has(run.cells, p) && !samePos(run.cells[0], p) && !samePos(run.cells[run.cells.length - 1], p);

/** The middle cell of a run, left/top-leaning for an even length: index `floor((length - 1) / 2)`. */
const middleOf = (cells: Pos[]): Pos => cells[Math.floor((cells.length - 1) / 2)];

/** The special stone one group of runs leaves, or null when it leaves none (three in a row only). */
function spawnFor(group: Run[], swapped: Pos[], kinds: Kinds): Spawn | null {
    const longest = group.reduce((best, run) => (run.cells.length > best.cells.length ? run : best), group[0]);
    const horizontal = group.filter((run) => run.dir === 'h');
    const vertical = group.filter((run) => run.dir === 'v');
    const crossing = horizontal
        .flatMap((run) => run.cells)
        .filter((p) => vertical.some((run) => has(run.cells, p)))
        .sort((x, y) => x.r - y.r || x.c - y.c);
    // A plus crossing is inner to both the horizontal run and the vertical run that cross there.
    const plus = crossing.filter(
        (p) => horizontal.some((run) => isInner(run, p)) && vertical.some((run) => isInner(run, p)),
    );

    let kind: Kind;
    let targets: Pos[];
    let fallback: Pos;
    if (longest.cells.length >= RAINBOW_MIN) {
        kind = 'rainbow';
        targets = longest.cells;
        fallback = middleOf(longest.cells);
    } else if (plus.length > 0) {
        kind = 'cross';
        targets = plus;
        fallback = plus[0];
    } else if (crossing.length > 0) {
        kind = 'bomb';
        targets = crossing;
        fallback = crossing[0];
    } else if (longest.cells.length >= LINE_MIN) {
        kind = longest.dir === 'h' ? 'lineCol' : 'lineRow';
        targets = longest.cells;
        fallback = middleOf(longest.cells);
    } else {
        return null;
    }
    const at = swapped.find((p) => has(targets, p)) ?? fallback;
    if (kinds[at.r][at.c] !== 'normal') return null; // a special stone already stands there: it just goes off
    return { r: at.r, c: at.c, color: kind === 'rainbow' ? RAINBOW : longest.color, kind };
}

/** The stones a colour stone swapped with a neighbour removes (the colour stones themselves included). */
function rainbowSeeds(board: Board, swapped: Pos[]): Pos[] {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const rainbows = swapped.filter((p) => board[p.r][p.c] === RAINBOW);
    if (rainbows.length === 0) return [];
    if (rainbows.length === 2) return rainbows;
    const rainbow = rainbows[0];
    const partner = swapped.find((p) => !samePos(p, rainbow)) as Pos;
    const color = board[partner.r][partner.c];
    const out: Pos[] = [rainbow];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (board[r][c] === color) out.push({ r, c });
    return out;
}

/** The cells a special stone at `p` removes when it goes off. A colour stone has no reach of its own (see sweep). */
function reach(kind: Kind, p: Pos, rows: number, cols: number): Pos[] {
    const out: Pos[] = [];
    if (kind === 'lineRow') for (let c = 0; c < cols; c++) out.push({ r: p.r, c });
    else if (kind === 'lineCol') for (let r = 0; r < rows; r++) out.push({ r, c: p.c });
    else if (kind === 'cross') {
        for (let c = 0; c < cols; c++) out.push({ r: p.r, c });
        for (let r = 0; r < rows; r++) if (r !== p.r) out.push({ r, c: p.c });
    } else if (kind === 'bomb') {
        for (let r = p.r - BOMB_RADIUS; r <= p.r + BOMB_RADIUS; r++) {
            for (let c = p.c - BOMB_RADIUS; c <= p.c + BOMB_RADIUS; c++) {
                if (r >= 0 && r < rows && c >= 0 && c < cols) out.push({ r, c });
            }
        }
    }
    return out;
}

/**
 * The cell a combo is centered on: the later of the two swapped cells in board order (lower row, or further right
 * on the same row). The same for either order the swap is given in, so the combo does not depend on which stone
 * the player touched first.
 */
function comboCenter(swapped: Pos[]): Pos {
    const [a, b] = swapped;
    return a.r > b.r || (a.r === b.r && a.c > b.c) ? a : b;
}

/**
 * The cells a combo of two swapped special stones removes, around its center: without a bomb the row and column
 * of the center; with one bomb three rows and three columns; with two bombs a square of radius COMBO_BOMB_RADIUS.
 * Clipped to the board.
 */
function comboReach(kinds: Kinds, swapped: Pos[], rows: number, cols: number): Pos[] {
    const center = comboCenter(swapped);
    const bombs = [kinds[swapped[0].r][swapped[0].c], kinds[swapped[1].r][swapped[1].c]].filter((k) => k === 'bomb').length;
    const out: Pos[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const dr = Math.abs(r - center.r);
            const dc = Math.abs(c - center.c);
            const hit =
                bombs === 2
                    ? dr <= COMBO_BOMB_RADIUS && dc <= COMBO_BOMB_RADIUS
                    : bombs === 1
                      ? dr <= BOMB_RADIUS || dc <= BOMB_RADIUS
                      : dr === 0 || dc === 0;
            if (hit) out.push({ r, c });
        }
    }
    return out;
}

/**
 * Decides one clear on `board` (already holding the swap, if any). `swapped` is the two cells of the swap, for
 * the first clear of a swap (the order does not matter: a combo is centered on the later cell in board order); it
 * is empty for the later laps of a chain. `rng` is used only when a colour stone is caught in a blast: it picks
 * one remaining colour to sweep. Returns null when nothing clears. The board and kinds are not changed.
 */
export function planClear(board: Board, kinds: Kinds, swapped: Pos[], rng: Rng = () => 0): ClearPlan | null {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const key = (p: Pos) => p.r * cols + p.c;
    const all = new Map<number, Pos>();
    const add = (p: Pos): boolean => {
        if (board[p.r][p.c] === null || all.has(key(p))) return false;
        all.set(key(p), p);
        return true;
    };

    const spawns = new Map<number, Spawn>();
    for (const group of groupRuns(findRuns(board), cols)) {
        for (const run of group) run.cells.forEach(add);
        const spawn = spawnFor(group, swapped, kinds);
        if (spawn) spawns.set(key(spawn), spawn);
    }
    // Two line / cross / bomb stones swapped (docs/spec/special-gems.md "組み合わせ"): the combo clears its area
    // around its center. The two swapped stones do not set off their own effects; other special stones in the area do.
    let combo: Set<number> | null = null;
    if (swapped.length === 2 && isComboPair(kinds, swapped[0], swapped[1])) {
        combo = new Set([key(swapped[0]), key(swapped[1])]);
        comboReach(kinds, swapped, rows, cols).forEach(add);
    }
    rainbowSeeds(board, swapped).forEach(add);
    if (all.size === 0) return null;

    // Special stones that go off set off the ones they reach, until nothing new is added. The stones about to be
    // made are not set off. A colour stone caught in a blast sweeps one colour still on the board (not counting
    // the stones this clear removes), picking uniformly among the colours not swept yet; a colour stone used in
    // the swap does not sweep.
    const swapRainbows = new Set(swapped.filter((p) => board[p.r][p.c] === RAINBOW).map(key));
    const swept = new Set<number>();
    const caught: Pos[] = [];
    const todo: Pos[] = [...all.values()];
    /** Sets off the line, bomb and cross stones still to look at, and notes the colour stones the clear catches. */
    const expand = (): void => {
        for (let p = todo.pop(); p; p = todo.pop()) {
            const k = key(p);
            if (spawns.has(k) || combo?.has(k)) continue;
            if (board[p.r][p.c] === RAINBOW) {
                if (!swapRainbows.has(k)) caught.push(p);
                continue;
            }
            for (const q of reach(kinds[p.r][p.c], p, rows, cols)) if (add(q)) todo.push(q);
        }
    };
    const sweep = (): void => {
        const present = new Set<number>();
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const color = board[r][c];
                if (color === null || color < 0) continue;
                const k = r * cols + c;
                const spawn = spawns.get(k);
                // A stone about to become a colour stone has no colour, so its old colour does not remain.
                if (spawn ? spawn.kind === 'rainbow' : all.has(k)) continue;
                present.add(color);
            }
        }
        const choices = [...present].filter((color) => !swept.has(color)).sort((x, y) => x - y);
        if (choices.length === 0) return;
        const color = choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
        swept.add(color);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (board[r][c] !== color) continue;
                const q = { r, c };
                if (add(q)) todo.push(q);
            }
        }
    };
    // Every line, bomb and cross effect is worked out before the sweeps, so a sweep never picks a colour that the same
    // clear removes anyway; stones a sweep brings in are expanded the same way before the next sweep.
    expand();
    for (let p = caught.shift(); p; p = caught.shift()) {
        sweep();
        expand();
    }

    const cleared = [...all.entries()]
        .filter(([k]) => !spawns.has(k))
        .sort(([x], [y]) => x - y)
        .map(([, p]) => p);
    return { cleared, spawned: [...spawns.values()], count: all.size };
}

/** Moves the kinds along with the stones that fell (the same moves `collapse` made on the board). */
export function applyFalls(kinds: Kinds, falls: Fall[]): void {
    for (const f of falls) {
        kinds[f.to][f.c] = kinds[f.from][f.c];
        kinds[f.from][f.c] = 'normal';
    }
}
