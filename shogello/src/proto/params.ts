// Prototype parameters. Every gameplay number lives here (matches docs/spec.md).
export const PARAMS = {
    boardSize: 9,
    // Total plies (both sides) before the game is decided by piece count.
    moveLimit: 100,
    // Othello stones each side may place (a placement must flip at least one piece).
    stoneStock: 10,
    // Number of rows from the enemy edge in which pieces may promote.
    promoteZone: 3,
    // CPU: score per flipped piece, bonus for promotion, random jitter ratio.
    cpuFlipScore: 10,
    cpuPromoteScore: 3,
    cpuKingFlipScore: 1000,
    cpuJitter: 0.1,
    cpuThinkMs: 400,
    // Layout (logical px).
    cell: 56,
    boardX: 18,
    boardY: 110,
    width: 540,
    height: 700,
} as const;

// 'O' is an Othello stone: it never moves once placed.
export type PieceType = 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P' | 'O';

// Initial layout, written from the top (CPU side) row 0 to bottom (player side) row 8.
// Lower-case letters are not used: owner is decided by the row position in buildInitialBoard.
export const INITIAL_BACK_RANK: PieceType[] = ['L', 'N', 'S', 'G', 'K', 'G', 'S', 'N', 'L'];
