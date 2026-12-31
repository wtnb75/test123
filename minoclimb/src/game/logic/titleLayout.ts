// Where the Title's name, the demo window and the START button sit, in logical px of the 360 x 720
// canvas (docs/spec/title-demo.md "layout"). The canvas itself is scaled to the window by Phaser's FIT.
import { P, WIDTH } from '../params';

export const TITLE_LAYOUT = {
    centerX: WIDTH / 2,
    nameY: 48,
    // 33 keeps the name clear of the shared game-list link (including the 44px tap area under the top inset)
    // and at least 14 CSS px at 667 x 310.
    nameSize: 33,
    // The best record line (shown only when there is a record): between the name and the demo window.
    bestY: 91,
    bestSize: 26,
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

/** The `STAGE 1` button's rect: left and top edges belong to it, right and bottom edges do not. */
export const TITLE_SECONDARY_RECT = {
    x: TITLE_LAYOUT.resumeSecondaryX - TITLE_LAYOUT.resumeWidth / 2,
    y: TITLE_LAYOUT.resumeY - TITLE_LAYOUT.resumeHeight / 2,
    width: TITLE_LAYOUT.resumeWidth,
    height: TITLE_LAYOUT.resumeHeight,
} as const;

export const onSecondaryButton = (x: number, y: number): boolean =>
    x >= TITLE_SECONDARY_RECT.x && x < TITLE_SECONDARY_RECT.x + TITLE_SECONDARY_RECT.width
    && y >= TITLE_SECONDARY_RECT.y && y < TITLE_SECONDARY_RECT.y + TITLE_SECONDARY_RECT.height;

/** The demo window and the uniform scale that fits the whole 360 x 720 board into it. */
export const DEMO_WINDOW = {
    x: P.DEMO_VIEW_X,
    y: P.DEMO_VIEW_Y,
    width: P.DEMO_VIEW_W,
    height: P.DEMO_VIEW_H,
    scale: P.DEMO_VIEW_W / WIDTH,
} as const;
