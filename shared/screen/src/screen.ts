// Screen arithmetic shared by the games (see README.md). Pure; no Phaser.

export interface ScreenSize {
    width: number;
    height: number;
}

export interface PortraitLimits {
    width: number;
    minHeight: number;
    maxHeight: number;
}

/**
 * The logical size for a viewport: the width is fixed and the height follows the viewport's aspect ratio,
 * clamped to the limits. An unknown viewport (a side that is not above 0) gives the minimum height.
 */
export function portraitSize(viewWidth: number, viewHeight: number, limits: PortraitLimits): ScreenSize {
    const { width, minHeight, maxHeight } = limits;
    const known = viewWidth > 0 && viewHeight > 0;
    const raw = known ? Math.round((width * viewHeight) / viewWidth) : minHeight;
    return { width, height: Math.min(Math.max(raw, minHeight), maxHeight) };
}

/** The scale Phaser's Scale.FIT applies to a logical size inside a viewport. */
export function fitScale(viewWidth: number, viewHeight: number, size: ScreenSize): number {
    return Math.min(viewWidth / size.width, viewHeight / size.height);
}

export interface RotatePromptConfig {
    /** The notice shows on a landscape viewport whose FIT scale is below this. */
    threshold: number;
    /** The on-screen size of the notice's text, in px. */
    realFontPx: number;
    /** The largest logical font size, so that the text fits the canvas. */
    maxFontPx: number;
}

export interface RotatePrompt {
    /** The FIT scale when the notice should show, otherwise null. */
    rotatePromptScale: (viewWidth: number, viewHeight: number, size: ScreenSize) => number | null;
    /** The logical font size that shows the notice at about `realFontPx` on screen. */
    promptFontSize: (scale: number) => number;
}

export function createRotatePrompt({ threshold, realFontPx, maxFontPx }: RotatePromptConfig): RotatePrompt {
    return {
        rotatePromptScale: (viewWidth, viewHeight, size) => {
            if (viewWidth <= viewHeight) return null;
            const scale = fitScale(viewWidth, viewHeight, size);
            return scale < threshold ? scale : null;
        },
        promptFontSize: (scale) => (scale <= 0 ? maxFontPx : Math.min(Math.ceil(realFontPx / scale), maxFontPx))
    };
}
