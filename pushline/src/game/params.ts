// Every number with gameplay weight lives here (docs/spec.md "parameters").
const HINT_COST = 3;

export const PARAMS = {
    // board
    cols: 5,
    rows: 6,
    cellSize: 80,
    // growing board (docs/spec/board-expansion.md): each stage applies at the first clear that reaches its line count
    growStages: [
        { lines: 10, cols: 6, rows: 6, cellSize: 66 },
        { lines: 20, cols: 6, rows: 7, cellSize: 66 },
        { lines: 30, cols: 7, rows: 7, cellSize: 56 },
    ],
    cellInset: 4,
    lumpRadius: 10,
    playerStartX: 2,
    playerStartY: 5,

    // moves
    startMoves: 30,
    maxMoves: 40,
    movesPerLine: 11,
    shortestBonus: 4,

    // fixed blocks
    initialFixed: 3,
    fixedGrowEvery: 2,
    maxFixed: 7,

    // difficulty / board generation
    solveBase: 6,
    solveGrowEvery: 2,
    solveMax: 10,
    scrambleExtraSteps: 8,
    scrambleMinPulls: 4,
    scrambleRetryFactor: 6,
    scramblePullProb: 0.85,
    spawnAttempts: 3000,
    spawnTimeLimitMs: 100,
    solveNodeCap: 60000,
    decoys: 2,
    keepLeftover: 2,
    // chance that a newly placed movable block becomes a lump of two (docs/spec/linked-blocks.md)
    lumpRate: 0.2,
    // easy-board floor and relocation of fixed blocks (docs/spec/board-generation.md)
    floorMin: 5,
    floorGap: 2,
    relocateCount: 2,
    relocateMax: 2,

    // input
    swipeMinPx: 24,
    walkStepMs: 70,
    maxUndo: 200,

    // flow
    endingMs: 500,

    // effects
    playerRadiusRatio: 0.3,
    crossInset: 14,
    crossWidth: 4,
    glowMs: 150,
    glowAlpha: 0.8,
    clearMs: 220,
    clearShrinkScale: 0.2,
    popMs: 220,
    popDelayMs: 110,
    // columns / rows added by a growing board fade in (docs/spec/board-expansion.md)
    growFadeMs: 150,
    pruneBlinkMs: 120,
    pruneBlinkAlpha: 0.25,
    pruneFadeMs: 500,
    shakeMs: 80,
    shakeIntensity: 0.004,

    // low-moves tension (docs/spec.md "warn" / "critical" moves)
    lowMovesWarn: 10,
    lowMovesCritical: 5,
    warnPeriodMs: 600,
    criticalPeriodMs: 300,
    warnScale: 1.15,
    criticalEdgeAlpha: 0.55,
    edgeWidth: 32,

    // polish (docs/spec.md "effects and UI")
    quitConfirmMs: 2000,
    recoveredMs: 600,
    recoveredRisePx: 40,
    tapMarkMs: 300,
    disabledAlpha: 0.4,
    startPulseMs: 1200,
    startPulseScale: 1.05,
    sceneFadeMs: 150,
    resultCaptionGap: 70,
    resultShortestGap: 60,
    // distance from the shortest-bonus row down to the best row
    resultBestGap: 45,
    bestKey: 'pushline.best',
    recoveredGap: 16,
    recoveredEdgeMargin: 4,
    tapRingRatio: 0.2,
    tapRingWidth: 4,
    tapFrameWidth: 6,

    // first-operation guide of the first game (docs/spec/effects.md "first-operation guide")
    startGuideShowMs: 6000,
    startGuideFadeMs: 300,
    startGuidePulseMs: 800,
    startGuideRingRatio: 0.42,
    startGuideRingWidth: 6,
    // hand size relative to one cell (the hand is 4x this long from the fingertip)
    startGuideFingerRatio: 0.15,

    // hint (docs/spec/hint.md)
    hintCost: HINT_COST,
    // usable only with at least this many moves (the cost plus one: the hint never ends the run)
    hintMinMoves: HINT_COST + 1,
    hintFrameWidth: 4,
    hintFillAlpha: 0.15,
    hintFrameMinAlpha: 0.5,
    hintPulseMs: 800,

    // title demo (docs/spec.md "Title" > "demo")
    demoStepMs: 220,
    demoWaitMs: 500,
    demoLines: 4,
    demoFadeMs: 300,
} as const;
