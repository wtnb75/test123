// The record as selectable text, for when the clipboard cannot be written (docs/spec/kifu.md).
// It is plain HTML on top of the canvas: text drawn on a canvas cannot be selected.

const ROOT_ID = 'kifu-overlay';

let current: { root: HTMLElement; close: () => void } | null = null;

/** Whether the text view is showing; the Scene that opened it ignores its own input meanwhile. */
export const isKifuOverlayOpen = (): boolean => current !== null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * Shows `text` in a read-only text area, selected, with a close button. It fills the safe area of the page
 * (inside the notch and the home indicator) and stays until it is closed, also when the Scene is rebuilt.
 */
export function showKifuOverlay(text: string): void {
    if (current) return;
    const root = el(
        'div',
        [
            'position: fixed',
            'top: env(safe-area-inset-top)',
            'right: env(safe-area-inset-right)',
            'bottom: env(safe-area-inset-bottom)',
            'left: env(safe-area-inset-left)',
            'z-index: 2000',
            'box-sizing: border-box',
            'display: flex',
            'flex-direction: column',
            'gap: 12px',
            'padding: 12px',
            'background: rgba(0, 0, 0, 0.94)',
            'color: #fff',
            'font: 16px/1.5 sans-serif',
        ].join(';'),
    );
    root.id = ROOT_ID;
    const message = el('p', 'margin: 0', 'コピーできませんでした。下の棋譜を選んでコピーしてください');
    const area = el(
        'textarea',
        [
            'flex: 1 1 auto',
            'min-height: 0',
            'width: 100%',
            'box-sizing: border-box',
            'resize: none',
            'padding: 8px',
            'font: 16px/1.5 monospace',
            'white-space: pre',
            'color: #fff',
            'background: #222',
            'border: 1px solid #888',
        ].join(';'),
    );
    area.readOnly = true;
    area.value = text;
    area.setAttribute('aria-label', '棋譜');
    const button = el(
        'button',
        [
            'flex: 0 0 auto',
            'min-height: 48px',
            'font: 18px sans-serif',
            'color: #fff',
            'background: #2f6fd6',
            'border: 2px solid #fff',
            'border-radius: 4px',
        ].join(';'),
        '閉じる',
    );
    button.type = 'button';
    root.append(message, area, button);

    const close = () => {
        window.removeEventListener('keydown', onKey, true);
        root.remove();
        current = null;
    };
    // Esc closes the view, and nothing else sees that key press (Result would leave for the Title).
    function onKey(event: KeyboardEvent) {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        event.preventDefault();
        close();
    }
    button.addEventListener('click', close);
    window.addEventListener('keydown', onKey, true);
    current = { root, close };

    document.body.append(root);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length); // select() alone is not enough on iOS
}
