import { TITLE_GUIDE_OFFSET, TITLE_START_HEIGHT, TITLE_START_WIDTH } from './constants';
import type { ScreenSize } from './screen';

/** Vertical anchors of the title's name, button and control guide in game pixels; everything is centred horizontally. */
export interface TitleLayout {
    centerX: number;
    nameY: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    guideY: number;
}

const NAME_Y_RATIO = 0.2;
const START_Y_RATIO = 0.6;

/** Places the title by ratios of the screen height (short side 768), see docs/spec/title-demo.md. */
export function computeTitleLayout(screen: ScreenSize): TitleLayout {
    const nameY = Math.round(NAME_Y_RATIO * screen.height);
    const startY = Math.round(START_Y_RATIO * screen.height);
    return {
        centerX: Math.round(screen.width / 2),
        nameY,
        startY,
        startWidth: TITLE_START_WIDTH,
        startHeight: TITLE_START_HEIGHT,
        guideY: startY + TITLE_GUIDE_OFFSET
    };
}
