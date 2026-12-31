// Where the Title's name, the demo window, the difficulty icons and the START button sit, in logical px of
// the 360 x 720 canvas (docs/spec/title-demo.md "layout"). The canvas itself is scaled to the window by
// Phaser's FIT.
import { P, WIDTH } from '../params';
import type { Difficulty } from './difficulty';

export const TITLE_LAYOUT = {
    centerX: WIDTH / 2,
    nameY: 48,
    // 33 keeps the name clear of the shared game-list link (including the 44px tap area under the top inset)
    // and at least 14 CSS px at 667 x 310.
    nameSize: 33,
    // The best record line (shown only when there is a record): between the name and the demo window.
    bestY: 91,
    bestSize: 26,
    // The difficulty icons (left slow, right normal) sit between the demo window (bottom 496) and the
    // buttons (top 640 single, 608 two). 104 px is 44.8 CSS px at 667 x 310 (the smallest scale).
    difficultyY: 552,
    difficultySlowX: 126,
    difficultyNormalX: 234,
    difficultyHitSize: 104,
    difficultyPlateSize: 84,
    buttonY: 672,
    startLabelSize: 28,
    // The two resume buttons (shown when the saved reached stage is 2 or more): side by side below the demo
    // window. 104 px is 44.8 CSS px at 667 x 310 (the smallest scale), and 164 px is 70.6 CSS px there.
    resumeY: 660,
    resumeWidth: 164,
    resumeHeight: 104,
    resumePrimaryX: 92,
    resumeSecondaryX: 268,
    resumeLabelSize: 26,
} as const;

interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Rectangles own their left and top edges and not their right and bottom edges. */
const inRect = (r: Rect, x: number, y: number): boolean =>
    x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

/** The `STAGE 1` button's rect: left and top edges belong to it, right and bottom edges do not. */
export const TITLE_SECONDARY_RECT = {
    x: TITLE_LAYOUT.resumeSecondaryX - TITLE_LAYOUT.resumeWidth / 2,
    y: TITLE_LAYOUT.resumeY - TITLE_LAYOUT.resumeHeight / 2,
    width: TITLE_LAYOUT.resumeWidth,
    height: TITLE_LAYOUT.resumeHeight,
} as const;

export const onSecondaryButton = (x: number, y: number): boolean => inRect(TITLE_SECONDARY_RECT, x, y);

/** The centre x of a difficulty icon (the left one is the slow turtle, the right one the normal rabbit). */
export const difficultyX = (difficulty: Difficulty): number =>
    (difficulty === 'slow' ? TITLE_LAYOUT.difficultySlowX : TITLE_LAYOUT.difficultyNormalX);

const hitRect = (centerX: number): Rect => ({
    x: centerX - TITLE_LAYOUT.difficultyHitSize / 2,
    y: TITLE_LAYOUT.difficultyY - TITLE_LAYOUT.difficultyHitSize / 2,
    width: TITLE_LAYOUT.difficultyHitSize,
    height: TITLE_LAYOUT.difficultyHitSize,
});

/** The two difficulty icons' tap areas (docs/spec.md "difficulty"): left/top included, right/bottom not. */
export const DIFFICULTY_RECTS: Record<Difficulty, Rect> = {
    slow: hitRect(TITLE_LAYOUT.difficultySlowX),
    normal: hitRect(TITLE_LAYOUT.difficultyNormalX),
};

/** The difficulty whose icon contains (x, y), or null outside both. */
export const onDifficultyIcon = (x: number, y: number): Difficulty | null => {
    if (inRect(DIFFICULTY_RECTS.slow, x, y)) return 'slow';
    if (inRect(DIFFICULTY_RECTS.normal, x, y)) return 'normal';
    return null;
};

/** The demo window and the uniform scale that fits the whole 360 x 720 board into it. */
export const DEMO_WINDOW = {
    x: P.DEMO_VIEW_X,
    y: P.DEMO_VIEW_Y,
    width: P.DEMO_VIEW_W,
    height: P.DEMO_VIEW_H,
    scale: P.DEMO_VIEW_W / WIDTH,
} as const;
