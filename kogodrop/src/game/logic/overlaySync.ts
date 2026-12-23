// Keeps a `position: fixed` DOM overlay on top of the game canvas. No Phaser or DOM dependency.

export interface CanvasRectSource {
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
}

export interface OverlayBoxStyle {
    left: string;
    top: string;
    width: string;
    height: string;
}

export interface ResizeSource {
    on(event: string, listener: () => void): unknown;
    off(event: string, listener: () => void): unknown;
}

/** Places the overlay on the canvas now and on every resize notice. Returns the function that stops following. */
export function followCanvas(
    style: OverlayBoxStyle,
    canvas: CanvasRectSource,
    resize: ResizeSource,
    resizeEvent: string,
): () => void {
    const place = () => {
        const rect = canvas.getBoundingClientRect();
        style.left = `${rect.left}px`;
        style.top = `${rect.top}px`;
        style.width = `${rect.width}px`;
        style.height = `${rect.height}px`;
    };
    place();
    resize.on(resizeEvent, place);
    return () => {
        resize.off(resizeEvent, place);
    };
}
