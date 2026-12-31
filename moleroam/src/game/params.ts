// Every number with gameplay weight lives here (see docs/spec.md "parameters" and "effects").

/** Share of pops that are cats, and chance of a combo, outside of a later stage (stage 1 and the Title's demo). */
const FRIEND_RATE = 0.25;
const COMBO_RATE = 0.2;

// Stage boards (docs/spec/stages.md): each stage's grid size per orientation and how many of its positions have a hole.
// Stage 1 is the original 8 x 6 landscape / 6 x 8 portrait board with 36 holes; stage 2 is 10 x 6 / 6 x 10 with 45.
const STAGE_BOARDS = [
    { cols: 8, rows: 6, portraitCols: 6, portraitRows: 8, openHoleCount: 36 },
    { cols: 10, rows: 6, portraitCols: 6, portraitRows: 10, openHoleCount: 45 },
] as const;

export const PARAMS = {
    viewW: 1024,
    viewH: 768,
    // wide layout (docs/spec/wide.md): landscape windows at least this wide, a wider fixed 1664 x 768 canvas
    wideAspectMin: 1.6,
    wideViewW: 1664,
    wideViewH: 768,
    boardCols: STAGE_BOARDS[0].cols,
    boardRows: STAGE_BOARDS[0].rows,
    holeSpacing: 320,
    // portrait layout (docs/spec/portrait.md): stage 1's 6 x 8 board, a taller view
    portraitViewW: 768,
    // the portrait height follows the window shape, kept within [Min, Max] (3:4 .. 3:7)
    portraitViewHMin: 1024,
    portraitViewHMax: 1792,
    portraitBoardCols: STAGE_BOARDS[0].portraitCols,
    portraitBoardRows: STAGE_BOARDS[0].portraitRows,
    hudMargin: 16,
    gameSeconds: 60,
    firstSpawnDelayMs: 500,
    spawnIntervalMs: 1200,
    maxActive: 4,
    // ramp-up (docs/spec.md "ramp"): from these game times the later phases' interval and cap apply
    rampMidAtMs: 20000,
    rampLateAtMs: 40000,
    spawnIntervalMidMs: 1000,
    maxActiveMid: 5,
    spawnIntervalLateMs: 800,
    maxActiveLate: 6,
    friendRate: FRIEND_RATE,
    decoyRate: 0.3,
    // clock item (docs/spec/items.md): share of non-cat pops that are clocks, and the time a clock adds
    itemRate: 0.05,
    itemTimeBonusMs: 3000,
    // bomb item (docs/spec/items.md): share of pops that are neither cat nor clock that are bombs
    bombRate: 0.03,
    // golden mole (docs/spec/golden-mole.md): share of the pops that are neither cat, clock nor bomb, how long it stays
    // up, its fixed score (no streak multiplier) and its direction arrow (colour and the white outline width, px)
    goldenRate: 0.05,
    goldenLifetimeMs: 1500,
    scoreGolden: 50,
    goldenArrowColor: 0xffaa00,
    goldenArrowOutlinePx: 3,
    comboRate: COMBO_RATE,
    // stages (docs/spec/stages.md): the cat share, combo share and target score (on the total score)
    stages: [
        { friendRate: FRIEND_RATE, comboRate: COMBO_RATE, targetScore: 600 },
        { friendRate: 0.35, comboRate: 0.35, targetScore: 1500 },
    ],
    // stage boards (docs/spec/stages.md): each stage's grid size (landscape / portrait) and open hole count
    stageBoards: STAGE_BOARDS,
    comboSize: 3,
    // combo patterns (docs/spec/combo-patterns.md): relative weights of cluster / line / surround / distant /
    // sequence, the smallest distance (grid cells, Euclidean) between the two holes of the distant pattern, and
    // the gap between the three holes of the sequence pattern (ms)
    comboWeightCluster: 1,
    comboWeightLine: 1,
    comboWeightSurround: 1,
    comboWeightDistant: 1,
    comboWeightSequence: 1,
    comboDistantMinCells: 4,
    comboSequenceDelayMs: 250,
    // moving holes (docs/spec/moving-holes.md): holes open at any time, and every `holeShiftIntervalMs` some close
    // (never one with a pop) and as many other positions open; a changing hole takes `holeTransitionMs` to change
    openHoleCount: STAGE_BOARDS[0].openHoleCount,
    holeShiftIntervalMs: 8000,
    holeShiftCount: 4,
    holeTransitionMs: 600,
    telegraphMs: 800,
    popLifetimeMs: 3000,
    hitRadius: 70,
    scoreMole: 10,
    scoreFriend: -20,
    // streak multiplier (docs/spec.md "streak"): +1x every `streakStep` consecutive mole hits, up to the max
    streakStep: 5,
    streakMaxMultiplier: 3,
    streakTextSize: 56,
    streakTextOffsetY: 120,
    streakTextRisePx: 40,
    streakTextMs: 600,
    scrollSpeed: 700,
    dragThresholdPx: 10,
    maxTouchPointers: 2,
    arrowMargin: 40,
    // wide layout (docs/spec/wide.md): the top of the arrow area sits below the HUD band so arrows never cross it
    wideArrowTopMargin: 140,
    edgeScrollZonePx: 90,
    edgeScrollSpeed: 600,
    endingMs: 500,
    hitShakeMs: 70,
    hitShakeIntensity: 0.003,
    catFlashMs: 180,
    catFlashColor: { r: 255, g: 40, b: 40 },
    catFlashAlpha: 0.35,
    arrowScale: 1.4,
    arrowPulseAmp: 0.1,
    arrowPulsePeriodMs: 500,
    floatTextRisePx: 70,
    floatTextMargin: 24,
    lowTimeSeconds: 10,
    lowTimePulse: 0.2,
    sceneFadeMs: 200,
    catShakeMs: 260,
    catShakeIntensity: 0.012,
    // Pop and hole look (docs/spec.md "Game board" and "Pop look"); sizes are logical px
    holeWidth: 150,
    holeHeight: 60,
    holeOffsetY: 20,
    moundWidth: 196,
    moundHeight: 82,
    headRadius: 42,
    headOffsetY: 14,
    popBaseWidth: 96,
    popBaseHeight: 28,
    popBaseOffsetY: 24,
    popOutlinePx: 4,
    popShadowWidth: 96,
    popShadowHeight: 36,
    popShadowOffsetX: 14,
    popShadowOffsetY: 24,
    popShadowAlpha: 0.3,
    eyeOffsetX: 0.32,
    eyeOffsetY: 0.1,
    eyeRadiusRatio: 0.14,
    noseOffsetY: 0.3,
    noseRadiusRatio: 0.22,
    earLengthRatio: 1.25,
    earInnerScale: 0.55,
    clockRadius: 46,
    clockRimPx: 6,
    bombRadius: 32,
    // presentation values the spec gives as "about" figures
    dustWidth: 120,
    dustHeight: 50,
    riseMs: 150,
    squashMs: 160,
    starCount: 8,
    starMs: 350,
    starSpread: 90,
    floatTextMs: 600,
    catFlyMs: 400,
    catFlyHeight: 160,
    ringMs: 300,
    retractMs: 150,
    // Buttons on the menu screens (docs/spec.md "layout"): shared by Title / StageClear / Result
    buttonWidth: 380,
    buttonHeight: 100,
    // First-operation guide at the start of a run (docs/spec/effects.md "first-operation guide")
    guideDragMs: 1200,
    guideTapMs: 1200,
    guideShowMs: 6000,
    guideTrackHalf: 90,
    guideSlideHalf: 60,
    guideFingerRadius: 14,
    guideFingerRing: 24,
    guideRingMin: 26,
    guideRingMax: 64,
    // Title demo (docs/spec/title-demo.md)
    demoRunSeconds: 40,
    demoFadeSeconds: 0.5,
    titleVeilAlpha: 0.3,
    demoScrollRatio: 0.6,
    demoReactionMs: 250,
    demoViewMarginRatio: 0.25,
    demoRoamXRatio: 0.3,
    demoRoamYRatio: 0.3,
    demoRoamXPeriod: 11,
    demoRoamYPeriod: 7,
    demoRoamDeadzone: 40,
} as const;
