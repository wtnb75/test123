// Prototype parameters. Keep in sync with the table in docs/spec.md.
export const PARAMS = {
    width: 540,
    height: 720,
    boardSize: 8,
    cellSize: 64,
    boardTop: 130,
    // Orthogonal neighbours only.
    swapDirections: [[1, 0], [-1, 0], [0, 1], [0, -1]] as const,
    flipDirections: [
        [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
    ] as const,
    cpuDelayMs: 600,
    flipMs: 250,
    cornerBonus: 8,
};
