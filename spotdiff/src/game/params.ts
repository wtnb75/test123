// Every number with gameplay weight lives here (see docs/spec.md "パラメータ表").
// Per-stage tables are indexed by stage - 1.
export const PARAMS = {
    landscape: { width: 1024, height: 768 },
    portrait: { width: 768, height: 1664 },
    wide: { width: 1664, height: 768 },
    wideAspectMin: 1.6,
    panelSize: 400,
    portraitPanelScale: 1.75,
    widePanelScale: 1.6,
    panelGap: 64,
    landscapePanelY: 200,
    portraitPanelY: [210, 950],
    widePanelY: 104,
    hudY: { landscape: 50, portrait: 80, wide: 34 },
    messageY: { landscape: 120, portrait: 150, wide: 78 },
    stageCount: 5,
    shapeCounts: [12, 18, 24, 30, 36],
    // Kinds shown per stage: the first N of SHAPE_KIND_ORDER (circle, rect, triangle, star, cross, hexagon);
    // ring-enabled sets add ring from ringFromStage on (docs/spec.md "図形の種類").
    shapeKinds: [3, 4, 5, 6, 6],
    // Ring shape (docs/spec.md "図形の種類"): still sets dated on or after `ringFromDate` (YYYYMMDD) mix in a ring
    // from `ringFromStage` on; earlier sets keep their exact old pictures. Band thickness is `size * ringThicknessRatio`
    // (outer radius `size`, inner radius `size - thickness`).
    ringFromDate: 20261229,
    ringFromStage: 3,
    ringThicknessRatio: 0.3,
    // Stripes (docs/spec/stripes.md): still sets dated on or after `stripeFromDate` (YYYYMMDD) make about `stripeRatio`
    // of the shapes of stages `stripeFromStage` and up striped, in direction 'h' or 'v' equally often. A striped candidate
    // takes the stripe-direction kind with probability `stripeDirChance`; otherwise the usual kinds are drawn with
    // `stripeMoveWeight` (move is rejected more often: its hit circle is the largest), `stripeToneWeight` and
    // `stripeRotateWeight` (the others weigh 1) so every kind keeps an 8-25% share. The stripe bands repeat every
    // `stripePeriodRatio * size` (band = half a period) and are darker by `stripeLightDelta` (at least as dark as 0).
    stripeFromDate: 20261230,
    stripeFromStage: 3,
    stripeRatio: 1 / 3,
    stripeDirChance: 0.5,
    stripeMoveWeight: 1.3,
    stripeToneWeight: 1.65,
    stripeRotateWeight: 1.65,
    // Sets dated `satFromDate` and later rebalance the weighted draw (see docs/spec/saturation-diff.md): the saturation
    // kind joins and the other weights rise so every kind keeps 8-25% of the differences (over stages 1-5; the
    // saturation kind over stages 3-5, where it can appear). Earlier stripe sets keep their exact old selection.
    stripeSatMoveWeight: 1.5,
    stripeSatToneWeight: 1.9,
    stripeSatRotateWeight: 1.9,
    stripeSatWeight: 1.4,
    stripePeriodRatio: 0.7,
    stripeLightDelta: 0.25,
    starInnerRatio: 0.4,
    crossArmRatio: 0.35,
    shapeSizeMin: 20,
    shapeSizeMax: [48, 44, 40, 36, 32],
    // Rotation difference (docs/spec/rotate.md): sets dated on or after `rotateFromDate` (YYYYMMDD) are the only ones
    // that use it (earlier sets stay exactly as they were); a non-circle candidate turns the second picture by one of
    // `rotateAngles` degrees, clockwise or anticlockwise.
    rotateFromDate: 20261226,
    rotateAngles: [30, 45],
    shapeSat: { min: 0.55, max: 0.9 },
    shapeLight: { min: 0.4, max: 0.6 },
    shapePadding: 20,
    placeAttemptsMax: 4000,
    overlapFactor: 0.65,
    diffCounts: [3, 4, 5, 6, 7],
    timeLimits: [60, 55, 50, 45, 40],
    hueShift: [120, 80, 55, 40, 30],
    // A colour difference also shifts the lightness by this much (every stage; see docs/spec/tone-diff.md).
    colorLightShift: 0.12,
    // Tone (lightness-only) difference: it appears from `toneFromStage` on; `toneDelta` is indexed by stage - 1 (0 = not used);
    // the shifted lightness must stay in [toneLightMin, toneLightMax] (the other direction is taken otherwise).
    // `toneDelta` must stay <= 0.3 so that one direction always fits for a lightness in `shapeLight`.
    toneFromStage: 3,
    toneDelta: [0, 0, 0.22, 0.18, 0.15],
    toneLightMin: 0.2,
    toneLightMax: 0.8,
    // Saturation difference (docs/spec/saturation-diff.md): still sets dated on or after `satFromDate` (YYYYMMDD) add it
    // from `satFromStage` on. Hue stays, the saturation moves by `satDelta` (indexed by stage - 1; 0 = not used); the
    // shifted saturation must stay in `shapeSat`, so the other direction is taken when it would leave it.
    // `satDelta` must stay <= (shapeSat.max - shapeSat.min) / 2 (0.175) so that one direction always fits; it is the
    // largest such delta because the colour difference it makes is already smaller than the tone difference's.
    // From `satLightFromDate` (YYYYMMDD) on, the saturation difference also moves the lightness by `satLightDelta`
    // (its own ± sign; the shape lightness 0.4-0.6 stays inside 0.28-0.72 without a range check). Earlier sets keep
    // their exact old pictures (no extra random number is drawn).
    satFromDate: 20261231,
    satFromStage: 3,
    satDelta: [0, 0, 0.175, 0.175, 0.175],
    satLightFromDate: 20270110,
    satLightDelta: 0.12,
    moveDist: [60, 44, 32, 24, 18],
    scaleDelta: [0.6, 0.45, 0.35, 0.28, 0.22],
    missPenalty: 5,
    // Motion mode (docs/spec/motion-mode.md): the swing's amplitude (panel px; the circle radius too), its period (ms),
    // the speed factor of "speed" difference shapes in the second picture, and the trajectory kinds each stage may
    // give a difference (indexed by stage - 1; later stages mix in direction and circle).
    motion: {
        amplitude: 12,
        periodMs: 3000,
        fastRatio: 1.7,
        kinds: [
            ['speed'],
            ['speed', 'direction'],
            ['speed', 'direction', 'circle'],
            ['speed', 'direction', 'circle'],
            ['speed', 'direction', 'circle'],
        ],
    },
    // HINT (see docs/spec.md "ヒント"): time cost, how long the circle shows, its radius over the judging circle
    hintPenaltySec: 5,
    hintShowMs: 1500,
    hintRadiusScale: 1.5,
    hintColor: 0x2a9d8f,
    // the HINT button's hit square (canvas px, at least this; it grows at small FIT scales to keep 44 CSS px) and the margin from the canvas edge
    hintHitPx: 136,
    hintMargin: 16,
    hintTextSize: 30,
    // Portrait row texts (HUD, message, HINT, RESET; see docs/spec/effects.md "縦レイアウトの小さい画面の文字"):
    // the base canvas size, and the smallest on-screen size (CSS px) of the HUD (main info) and of the other rows (secondary).
    portraitRowTextSize: 36,
    hudRealMinPx: 14,
    rowRealMinPx: 11,
    // Zoom (see docs/spec/zoom.md): scale range, wheel step per 100 deltaY (capped at wheelDeltaMax; one "line" = wheelLinePx),
    // the largest move (CSS px) that still counts as a tap, and the pinch start gap (CSS px) under which the pinch ratio is 1.
    zoomMin: 1,
    zoomMax: 3,
    wheelStep: 1.1,
    wheelDeltaMax: 300,
    wheelLinePx: 16,
    tapSlop: 10,
    pinchMinCssPx: 1,
    hitMargin: 14,
    bgDots: 14,
    bgDotRadius: { min: 8, max: 26 },
    // Background difference (docs/spec.md "背景の差分"): still sets dated on or after `bgDiffFromDate` (YYYYMMDD)
    // may hide one decoration circle in the right picture from `bgDiffFromStage` on, with hit radius r + hitMargin.
    bgDiffFromDate: 20261227,
    bgDiffFromStage: 3,
    regenMax: 50,
    stageClearPauseMs: 900,
    resultRevealMs: 1500,
    pauseOverlayAlpha: 1,
    resumeInputLockMs: 300,
    missShakeMs: 120,
    missShakeIntensity: 0.004,
    markLineWidth: 4,
    markColor: 0xe63946,
    revealMarkColor: 0xffd166,
    missMarkMs: 400,
    missMarkSize: 28,
    missMarkLineWidth: 5,
    missMarkMax: 4,
    missPopupMs: 600,
    missPopupRise: 40,
    popupEdgeMargin: 40,
    hitPopMs: 150,
    hitPopFrom: 0.6,
    lowTimeSec: 10,
    lowTimeColor: '#ff6b6b',
    lowTimePulse: 0.1,
    lowTimePulseMs: 1000,
    msgPopMs: 250,
    msgPopFrom: 0.8,
    msgPopPeak: 1.15,
    promptPulseMs: 1600,
    promptPulseMin: 0.5,
    resultFadeMs: 300,
    // "TITLE" button on the Result (docs/spec.md "Result"): centre y offset from the layout centre, size, text size (canvas px; every layout kind).
    resultTitleButton: { dy: 240, w: 320, h: 100, size: 36 },

    // Title demo (see docs/spec.md "Title" > "デモ")
    demoStages: 2,
    demoSeedSet: 0,
    demoWaitMs: 900,
    demoTapMs: 700,
    demoFadeMs: 300,
    demoRingMs: 400,
    demoRingFrom: 12,
    demoRingTo: 40,
    demoRingWidth: 4,
    demoRingColor: 0xffffff,
    // Title layout per layout kind: text rows (centre y), the panels' display scale (spec: `titlePanelScale`) and top (portrait: the two tops).
    titleLayout: {
        portrait: { nameY: 130, taglineY: 230, dateY: 300, promptY: 1480, panelScale: 1.25, panelY: [380, 920] },
        landscape: { nameY: 60, taglineY: 125, dateY: 175, promptY: 700, panelScale: 1, panelY: [220, 220] },
        wide: { nameY: 60, taglineY: 125, dateY: 175, promptY: 700, panelScale: 1, panelY: [220, 220] },
    },

    // Help (see docs/spec/how-to-play.md)
    helpInputLockMs: 300,
    // "HOW TO PLAY" button on the Title per layout kind: centre, size and text size, in canvas px.
    helpButton: {
        portrait: { x: 572, y: 1590, w: 360, h: 88, size: 32 },
        landscape: { x: 840, y: 700, w: 240, h: 60, size: 28 },
        wide: { x: 1464, y: 690, w: 320, h: 110, size: 40 },
    },
    // "MOTION MODE" button on the Title (same sizes as the HOW TO PLAY button; left of the prompt, portrait: left of the HOW TO PLAY button).
    motionButton: {
        portrait: { x: 196, y: 1590, w: 360, h: 88, size: 32 },
        landscape: { x: 184, y: 700, w: 240, h: 60, size: 28 },
        wide: { x: 200, y: 690, w: 320, h: 110, size: 40 },
    },
    // Help screen per layout kind: heading, the six lines, the grid of difference figures (cell centres `cols`, swatch tops `rowTops`), prompt.
    helpLayout: {
        portrait: {
            headingY: 110, headingSize: 56, bodyX: 40, bodySize: 32, bodyWrap: 688, bodyTop: 200, bodyPitch: 88,
            cols: [192, 576], rowTops: [790, 994, 1198], swatch: 120, swatchGap: 24, labelSize: 32, labelDy: 150, promptY: 1540,
        },
        landscape: {
            headingY: 50, headingSize: 48, bodyX: 40, bodySize: 28, bodyWrap: 460, bodyTop: 110, bodyPitch: 72,
            cols: [650, 870], rowTops: [130, 280, 430], swatch: 80, swatchGap: 16, labelSize: 24, labelDy: 102, promptY: 700,
        },
        wide: {
            headingY: 50, headingSize: 56, bodyX: 60, bodySize: 32, bodyWrap: 800, bodyTop: 110, bodyPitch: 64,
            cols: [1000, 1240, 1480], rowTops: [130, 330], swatch: 96, swatchGap: 16, labelSize: 32, labelDy: 126, promptY: 700,
        },
    },
} as const;
