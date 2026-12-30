// Block kinds, ball hits and explosions (pure; no Phaser).

/** A cell of the board. A cracked hard block has taken one of its two hits. */
export type Block = 'empty' | 'normal' | 'hard' | 'cracked' | 'explosive';

export function isStanding(block: Block): boolean {
    return block !== 'empty';
}

/** The eight cells around a cell, in row / column order. */
const NEIGHBOURS = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
] as const;

/** Clears a block and, if it was explosive, every standing block in the eight cells around it. */
function breakBlockAt(blocks: Block[][], row: number, col: number): void {
    const block = blocks[row][col];
    blocks[row][col] = 'empty';
    if (block !== 'explosive') return;
    for (const [dr, dc] of NEIGHBOURS) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= blocks.length || c < 0 || c >= blocks[r].length) continue;
        if (!isStanding(blocks[r][c])) continue;
        breakBlockAt(blocks, r, c);
    }
}

/** One hit on a block: a hard block cracks and stays; anything else breaks, and an explosive takes its neighbours. */
export function hitBlock(blocks: Block[][], row: number, col: number): void {
    const block = blocks[row][col];
    if (!isStanding(block)) return;
    if (block === 'hard') {
        blocks[row][col] = 'cracked';
        return;
    }
    breakBlockAt(blocks, row, col);
}
