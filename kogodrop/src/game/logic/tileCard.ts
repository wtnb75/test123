// Sizes of the falling tile card and the texts around it (docs/spec.md "画面の大きさ（論理サイズ）").

export const TILE_MIN_SIZE_PX = 84;
const TILE_TEXT_MARGIN_PX = 36;
const TILE_TEXT_MARGIN_X_PX = 40;

export function tileFontPx(value: string, tileLang: string): number {
    if (tileLang === 'en') {
        return value.length > 12 ? 24 : value.length > 6 ? 28 : 36;
    }
    return value.length > 6 ? 32 : 36;
}

/** The card size for the measured text. A Japanese tile is a vertical column, so its width is the minimum. */
export function tileCardSize(textWidth: number, textHeight: number, isJapanese: boolean) {
    return {
        width: Math.max(isJapanese ? 0 : textWidth + TILE_TEXT_MARGIN_X_PX, TILE_MIN_SIZE_PX),
        height: Math.max(textHeight + TILE_TEXT_MARGIN_PX, TILE_MIN_SIZE_PX),
    };
}

export function flashWordFontPx(value: string): number {
    if (value.length > 10) return 28;
    if (value.length > 6) return 36;
    return 44;
}

export function slotFontPx(text: string): number {
    if (text.length > 20) return 14;
    if (text.length > 14) return 16;
    if (text.length > 8) return 19;
    return 22;
}
