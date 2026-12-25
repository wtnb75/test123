import { BUTTON_INSET, HALF_BUTTON_GAP } from './constants';
import type { ScreenSize } from './screen';

export interface ButtonCentre {
    x: number;
    y: number;
}

export interface ReleaseButtons {
    full: ButtonCentre;
    half: ButtonCentre;
}

/** Where the two touch buttons sit on the screen: bottom right, and directly to its left (docs/spec.md). */
export function releaseButtons(screen: ScreenSize): ReleaseButtons {
    const y = screen.height - BUTTON_INSET;
    return {
        full: { x: screen.width - BUTTON_INSET, y },
        half: { x: screen.width - BUTTON_INSET - HALF_BUTTON_GAP, y }
    };
}
