// Shared Vitest config for every game. Phaser-dependent glue (scenes, entry
// points) is excluded from coverage; the game logic must stay above 90%.
export default {
    test: {
        environment: 'node',
        // A guard against hung tests, not a speed check. It is wall-clock time: with every package's tests
        // in parallel on a busy machine, the exhaustive and property tests (up to ~6 s alone) have taken
        // over 30 s.
        testTimeout: 120000,
        // Every package shares node_modules/.vitest-cache at the workspace root, and Vitest removes the
        // whole directory when the lockfile has changed. Under `pnpm -r` the parallel runs race on that
        // removal and fail with ENOTEMPTY, so the on-disk module cache stays off.
        fsModuleCache: false,
        include: ['src/**/*.test.ts'],
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            exclude: [
                'src/**/*.test.ts',
                'src/**/*.d.ts',
                'src/main.ts',
                'src/game/main.ts',
                'src/game/scenes/**'
            ],
            thresholds: {
                statements: 90,
                branches: 90,
                functions: 90,
                lines: 90
            }
        }
    }
};
