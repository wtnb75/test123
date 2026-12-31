// The stage framework (docs/spec/stages.md): which stage a new Game starts with, and the wordless
// texts and the heading size that show it. Pure logic, no Phaser: the Scene passes in what it measured.

/** What starts a Game: Title's START, the Result's "next stage", "same stage again" and "back to Title". */
export type StageStart = 'start' | 'next' | 'again' | 'title';

/** The first stage, and the one the Title's `STAGE 1` button (or START with no saved stage) begins with. */
export const FIRST_STAGE = 1;
/** Highest stage the dev stage selection accepts (the game itself has no last stage). */
export const DEV_MAX_STAGE = 99;

/** The stage number the Game that `how` starts has, given the stage that was being played (or just cleared). */
export function stageAfter(how: StageStart, current: number): number {
    switch (how) {
        case 'next':
            return current + 1;
        case 'again':
            return current;
        default:
            return FIRST_STAGE;
    }
}

/** The Title start button: the label and the stage it starts. */
export interface TitleStartButton {
    label: string;
    stage: number;
}

export interface TitleStart {
    primary: TitleStartButton;
    /** The `STAGE 1` button, shown only when there is a saved stage to resume from. */
    secondary: TitleStartButton | null;
}

/**
 * The Title start choices: `▶ STAGE n` + `STAGE 1` when the saved reached stage is 2 or more; otherwise
 * the single START button (stage 1).
 */
export function titleStart(savedStage: number | null): TitleStart {
    if (savedStage !== null && savedStage >= 2) {
        return {
            primary: { label: `▶ STAGE ${savedStage}`, stage: savedStage },
            secondary: { label: `STAGE ${FIRST_STAGE}`, stage: FIRST_STAGE },
        };
    }
    return {
        primary: { label: 'START', stage: FIRST_STAGE },
        secondary: null,
    };
}

/** The height readout: an up arrow, the height and the goal (`↑ 7 / 15`). */
export function heightText(height: number, goal: number): string {
    return `↑ ${height} / ${goal}`;
}

/** The HUD line: `STAGE n` and the height, or the height only for the demo behind the Title (`stage` is null). */
export function hudText(stage: number | null, height: number, goal: number): string {
    const heightPart = heightText(height, goal);
    return stage === null ? heightPart : `STAGE ${stage}  ${heightPart}`;
}

/** The stacking side's tetris score, shown small under the HUD line of `Game`. */
export function tetrisScoreText(score: number): string {
    return `SCORE ${score}`;
}

/** The heading of a cleared stage. */
export function clearHeading(stage: number): string {
    return `STAGE ${stage} CLEAR`;
}

/** The heading of a lost round. */
export const GAME_OVER_HEADING = 'GAME OVER';

/** The heading's largest font size (px) and the narrowest it may shrink to. */
export const HEADING_MAX_SIZE = 40;
export const HEADING_MIN_SIZE = 18.3;
/** The widest the heading may be: the 360 px canvas minus 10 px on each side. */
export const HEADING_MAX_WIDTH = 340;

/**
 * The largest whole font size from `max` down to `min` at which `measure(size)` (the text's width at that
 * size) is within `maxWidth`. When even `min` is too wide, `min` is returned.
 */
export function fitFontSize(
    measure: (size: number) => number,
    maxWidth: number,
    max = HEADING_MAX_SIZE,
    min = HEADING_MIN_SIZE,
): number {
    for (let size = max; size > min; size--) {
        if (measure(size) <= maxWidth) return size;
    }
    return min;
}
