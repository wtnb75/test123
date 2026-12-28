import { type GameObjects, type Input, Scale, type Scene } from 'phaser';
import { FONT_BUTTON } from '../params';
import type { Rect } from '../logic/layout';
import { computeScreenSize, promptFontSize, ROTATE_PROMPT_TEXT, rotatePromptScale, type ScreenSize } from '../logic/screen';

export const UI_FONT = 'sans-serif';

export const BG_COLOR = 0x2b2b2b;
export const COLOR = {
    text: '#ffffff',
    sub: '#cccccc',
    accent: '#ffe066',
    dim: '#777777',
    board: 0xe8c98a,
    player: 0x2f6fb5,
    cpu: 0xb5452f,
    selected: 0xf5e04a,
    target: 0x6fcf6f,
    lastMove: 0xffffff,
    kingFrame: 0xff3b3b,
    cursor: 0x00e5ff,
    button: 0x2f6fd6,
    buttonDim: 0x444444,
    buttonPressed: 0x2557ab,
    accentFrame: 0xffe066,
    dangerKing: 0xd32f2f,
    dangerPiece: 0xffb300,
    dangerEdge: 0x4a2b00,
    hintButton: 0x6a3dbb,
    hintFrame: 0xf0b0ff,
    hintMark: 0xc77dff,
    blunderCell: 0xe2a59a,
    blunderMark: 0xd32f2f,
    blunderText: '#ff9a8a',
    disabled: 0x555555,
    feedbackRight: '#8be28b',
    feedbackWrong: '#ff9a8a',
} as const;

/** The area Scale.FIT fits the canvas into (the parent element), so checks match the real scale. */
const viewport = (scene: Scene): ScreenSize => ({
    width: scene.scale.parentSize.width,
    height: scene.scale.parentSize.height,
});

const targetScreenSize = (scene: Scene): ScreenSize => {
    const v = viewport(scene);
    return computeScreenSize(v.width, v.height);
};

const differsFromCanvas = (scene: Scene, size: ScreenSize): boolean =>
    size.width !== scene.scale.gameSize.width || size.height !== scene.scale.gameSize.height;

/** Whether the logical size the viewport asks for differs from the canvas. */
export const screenSizeChanged = (scene: Scene): boolean => differsFromCanvas(scene, targetScreenSize(scene));

/** Logical size for the current viewport; switches the canvas to it when different. Returns the size in use. */
export function applyScreenSize(scene: Scene): ScreenSize {
    const size = targetScreenSize(scene);
    if (differsFromCanvas(scene, size)) scene.scale.setGameSize(size.width, size.height);
    return size;
}

export const addLabel = (
    scene: Scene,
    x: number,
    y: number,
    text: string,
    size: number,
    color: string = COLOR.text,
): GameObjects.Text =>
    scene.add.text(x, y, text, { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' }).setOrigin(0.5);

/**
 * A tappable button: it acts when a pointer that went down on it while `accepting()` is released over it.
 * The label is `FONT_BUTTON` px; the rectangle is `rect`.
 */
export function addButton(
    scene: Scene,
    rect: Rect,
    label: string,
    onPress: () => void,
    accepting: () => boolean = () => true,
): void {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const box = scene.add.rectangle(cx, cy, rect.w, rect.h, COLOR.button).setStrokeStyle(3, 0xffffff);
    addLabel(scene, cx, cy, label, FONT_BUTTON);
    const zone = scene.add.zone(cx, cy, rect.w, rect.h).setInteractive({ useHandCursor: true });
    let downId: number | null = null;
    const look = () => box.setFillStyle(downId !== null ? COLOR.buttonPressed : COLOR.button);
    zone.on('pointerdown', (p: Input.Pointer) => {
        if (!accepting()) return;
        if (!p.wasTouch && !p.leftButtonDown()) return; // only the left mouse button or a touch presses
        downId = p.id;
        look();
    });
    zone.on('pointerup', (p: Input.Pointer) => {
        const pressed = downId === p.id;
        downId = null;
        look();
        if (pressed && !p.wasCanceled && accepting()) onPress();
    });
    zone.on('pointerout', () => {
        downId = null; // sliding off cancels the press
        look();
    });
    const dropOutside = () => {
        downId = null;
        look();
    };
    scene.input.on('pointerupoutside', dropOutside);
    scene.events.once('shutdown', () => scene.input.off('pointerupoutside', dropOutside));
}

/**
 * A tappable choice (one of a group): the same accept / cancel rules as `addButton` (without the pressed look);
 * it only shows whether it is the chosen one.
 * Returns a function that sets the look (chosen = bright with a yellow frame, otherwise dim).
 */
export function addChoice(
    scene: Scene,
    rect: Rect,
    label: string,
    onPress: () => void,
    accepting: () => boolean = () => true,
): (chosen: boolean) => void {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const box = scene.add.rectangle(cx, cy, rect.w - 4, rect.h, COLOR.buttonDim);
    const text = addLabel(scene, cx, cy, label, FONT_BUTTON, COLOR.dim);
    const zone = scene.add.zone(cx, cy, rect.w, rect.h).setInteractive({ useHandCursor: true });
    let downId: number | null = null;
    zone.on('pointerdown', (p: Input.Pointer) => {
        if (!accepting()) return;
        if (!p.wasTouch && !p.leftButtonDown()) return;
        downId = p.id;
    });
    zone.on('pointerup', (p: Input.Pointer) => {
        const pressed = downId === p.id;
        downId = null;
        if (pressed && !p.wasCanceled && accepting()) onPress();
    });
    zone.on('pointerout', () => {
        downId = null;
    });
    return (chosen) => {
        box.setFillStyle(chosen ? COLOR.button : COLOR.buttonDim);
        box.setStrokeStyle(chosen ? 4 : 0, COLOR.accentFrame);
        text.setColor(chosen ? COLOR.text : COLOR.sub);
    };
}

/** Depth of the rotate notice: above everything else. */
const PROMPT_DEPTH = 1000;

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and too small to read.
 * While `active`, the Scene must ignore input. Its listener is removed on shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly layer: GameObjects.Container;
    private readonly text: GameObjects.Text;
    /** False until the constructor has finished: its own first refresh is not a change. */
    private constructed = false;

    /** `onChange` runs whenever the notice appears or disappears after construction. */
    constructor(
        private readonly scene: Scene,
        private readonly onChange?: () => void,
    ) {
        const { width, height } = scene.scale.gameSize;
        const bg = scene.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.92);
        this.text = addLabel(scene, width / 2, height / 2, ROTATE_PROMPT_TEXT, FONT_BUTTON);
        this.layer = scene.add.container(0, 0, [bg, this.text]).setDepth(PROMPT_DEPTH).setVisible(false);
        bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
        this.constructed = true;
    }

    refresh(): void {
        const v = viewport(this.scene);
        const scale = rotatePromptScale(v.width, v.height, this.scene.scale.gameSize);
        const was = this.active;
        this.active = scale !== null;
        if (scale !== null) this.text.setFontSize(promptFontSize(scale));
        this.layer.setVisible(this.active);
        // Only a real change reaches the Scene, so it can redraw what depends on whether input is accepted.
        if (this.constructed && was !== this.active) this.onChange?.();
    }
}

/**
 * Leaves the Scene for another at most once: a second input in the same frame would otherwise queue two
 * Scene starts and leave both running.
 */
export class SceneExit {
    private left = false;

    constructor(private readonly scene: Scene) {}

    /** Whether the Scene is already on its way out. */
    get leaving(): boolean {
        return this.left;
    }

    to(key: string, data: object = {}): void {
        if (this.left) return;
        this.left = true;
        // Always pass data: Phaser keeps a Scene's previous start data when given none.
        this.scene.scene.start(key, data);
    }
}

/**
 * Runs `handler` with the key's name (`KeyboardEvent.key`) on a keydown, ignoring auto-repeat, IME composition
 * and Ctrl / Alt / Meta combinations; removed on Scene shutdown.
 */
export function onKeyDown(scene: Scene, handler: (key: string) => void): void {
    const kb = scene.input.keyboard;
    if (!kb) return;
    const listener = (event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return;
        handler(event.key);
    };
    kb.on('keydown', listener);
    scene.events.once('shutdown', () => kb.off('keydown', listener));
}
