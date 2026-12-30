import { Scale, type GameObjects, type Input, type Scene } from 'phaser';
import { BUTTON_H, BUTTON_W, FONT_BUTTON, ROTATE_ICON } from '../params';
import { BestStore } from 'best-store';
import { ButtonPress, buttonLook } from '../logic/buttons';
import { rotatePromptScale } from '../logic/screen';
import { addText, logicalSize, toLogical } from './render';

export const UI_FONT = 'sans-serif';
export const MONO_FONT = 'monospace';

export const BG_COLOR = '#101830';
export const COLOR = {
    text: '#ffffff',
    sub: '#ccd6e0',
    accent: '#ffd166',
    word: '#9fb4ff',
    locked: '#ffffff',
    typed: '#ffd84d',
    floor: 0xff5555,
    warn: '#ff6b6b',
    /** Words cleared by a board wipe (grey, not the red of a word that landed). */
    wiped: '#8a8f9c',
    lockBand: 0xffffff,
    /** Gold words: the text, and the frame behind it (oranger than the yellow of typed letters). */
    gold: '#ffaa1f',
    goldFrame: 0xffaa1f,
    /** The floor line while it glows after a landing (it fades back to `floor`). */
    floorGlow: 0xffffff,
    button: 0x2f6fd6,
    buttonPressed: 0x2557ab,
    buttonHover: 0x4a86e8,
} as const;

/** Draw order, back to front; the rotate notice is above all of it. */
export const DEPTH = { base: 0, band: 1, pop: 2, frame: 3, word: 4, typed: 5, fx: 6, hud: 7, guide: 8 } as const;

const BUTTON_LOOK_COLOR = { normal: COLOR.button, pressed: COLOR.buttonPressed, hover: COLOR.buttonHover } as const;

/** One store for the whole page, so the in-memory fallback survives Scene changes. */
export const bestStore = new BestStore('typerain');

export const addLabel = (
    scene: Scene,
    x: number,
    y: number,
    text: string,
    size: number,
    color: string = COLOR.text,
    font: string = UI_FONT,
): GameObjects.Text =>
    addText(scene, x, y, text, { fontFamily: font, fontSize: `${size}px`, color, align: 'center' }, 0.5, 0.5);

export interface ButtonHandle {
    /** Move the button (the logical height changed). */
    moveTo(x: number, y: number): void;
    /** Forget every press and redraw (the rotate notice appeared or went away); hover is re-read from the mouse. */
    reset(): void;
    /** Redraw the look from the current state (input just became accepted: a mouse resting on it shows hover). */
    refresh(): void;
}

/**
 * A tappable button: it acts when a pointer that went down on it while `accepting()` is released over it.
 * It shows pressed / hover looks; the look scales, the tap area doesn't.
 */
export function addButton(
    scene: Scene,
    x: number,
    y: number,
    label: string,
    onPress: () => void,
    width: number = BUTTON_W,
    accepting: () => boolean = () => true,
): ButtonHandle {
    const box = scene.add.rectangle(0, 0, width, BUTTON_H, COLOR.button).setStrokeStyle(3, 0xffffff);
    const text = addLabel(scene, 0, 0, label, FONT_BUTTON);
    const visual = scene.add.container(x, y, [box, text]);
    // The tap area is a separate zone so scaling the look doesn't change it.
    const zone = scene.add.zone(x, y, width, BUTTON_H).setInteractive({ useHandCursor: true });
    const press = new ButtonPress();
    // Hover belongs to the mouse only: a finger's events never change it.
    let hover = false;
    const mouseIsOver = () => {
        const mouse = scene.input.mousePointer;
        // The pointer is in canvas pixels, the zone in logical coordinates. (The camera's own conversion is only
        // refreshed when drawing, so right after a zoom change it would be stale.)
        return !mouse.isDown && zone.getBounds().contains(toLogical(scene, mouse.x), toLogical(scene, mouse.y));
    };
    const refresh = () => {
        const look = buttonLook(press.isPressed, hover, accepting());
        box.setFillStyle(BUTTON_LOOK_COLOR[look]);
    };
    zone.on('pointerdown', (p: Input.Pointer) => {
        // Only the left mouse button (or a touch) presses a button: a right click is not a tap.
        if (!p.wasTouch && !p.leftButtonDown()) return;
        press.down(p.id, accepting());
        refresh();
    });
    zone.on('pointerup', (p: Input.Pointer) => {
        if (!p.wasTouch && p.button !== 0) return;
        // A touch the OS cancelled arrives as an up event too: not a release.
        if (p.wasCanceled) press.drop(p.id);
        else if (press.release(p.id)) onPress();
        if (!p.wasTouch) hover = true; // a mouse is still over the button after the click
        refresh();
    });
    zone.on('pointerover', (p: Input.Pointer) => {
        if (!p.wasTouch) hover = !p.isDown;
        refresh();
    });
    zone.on('pointerout', (p: Input.Pointer) => {
        if (!p.wasTouch) hover = false;
        press.drop(p.id); // sliding off cancels the press; coming back doesn't register it again
        refresh();
    });
    const dropOutside = (p: Input.Pointer) => {
        press.drop(p.id);
        refresh();
    };
    scene.input.on('pointerupoutside', dropOutside);
    scene.events.once('shutdown', () => {
        scene.input.off('pointerupoutside', dropOutside);
        press.clear();
    });
    refresh();
    return {
        moveTo(nx, ny) {
            visual.setPosition(nx, ny);
            zone.setPosition(nx, ny);
        },
        reset() {
            press.clear();
            hover = mouseIsOver();
            refresh();
        },
        refresh() {
            hover = mouseIsOver();
            refresh();
        },
    };
}

/** The area Scale.FIT fits the canvas into (the parent element). */
const viewport = (scene: Scene) => ({ width: scene.scale.parentSize.width, height: scene.scale.parentSize.height });

/** Depth of the rotate notice: above everything else. */
const PROMPT_DEPTH = 1000;

/** The rotated-phone icon: a portrait phone outline with a turning arrow around it (no text). */
export function drawRotateIcon(g: GameObjects.Graphics, x: number, y: number): void {
    const { phoneWidth, phoneHeight, phoneRadius, stroke, arrowRadius, arrowHead } = ROTATE_ICON;
    g.lineStyle(stroke, 0xffffff, 1).strokeRoundedRect(
        x - phoneWidth / 2,
        y - phoneHeight / 2,
        phoneWidth,
        phoneHeight,
        phoneRadius,
    );
    g.lineStyle(stroke * 0.6, 0xffffff, 1).lineBetween(
        x - phoneWidth * 0.19,
        y + phoneHeight / 2 - stroke * 2.5,
        x + phoneWidth * 0.19,
        y + phoneHeight / 2 - stroke * 2.5,
    );
    // The turning arrow over the top, ending in a head that points the way the phone turns.
    const color = 0xffe680;
    const from = Math.PI * 1.15;
    const tip = Math.PI * 1.45;
    g.lineStyle(stroke, color, 1).beginPath().arc(x, y, arrowRadius, from, tip).strokePath();
    const tx = x + Math.cos(tip) * arrowRadius;
    const ty = y + Math.sin(tip) * arrowRadius;
    const nx = Math.cos(tip);
    const ny = Math.sin(tip);
    const ux = -Math.sin(tip);
    const uy = Math.cos(tip);
    const baseX = tx - ux * arrowHead * 0.2;
    const baseY = ty - uy * arrowHead * 0.2;
    g.fillStyle(color, 1).fillTriangle(
        tx + ux * arrowHead,
        ty + uy * arrowHead,
        baseX + nx * arrowHead,
        baseY + ny * arrowHead,
        baseX - nx * arrowHead,
        baseY - ny * arrowHead,
    );
}

/** A play triangle in a circle: resume from pause (no text). */
export function drawPlayIcon(g: GameObjects.Graphics, x: number, y: number, radius: number): void {
    g.lineStyle(4, 0xffffff, 1).strokeCircle(x, y, radius);
    g.fillStyle(0xffffff, 1).fillTriangle(
        x - radius * 0.35,
        y - radius * 0.5,
        x - radius * 0.35,
        y + radius * 0.5,
        x + radius * 0.55,
        y,
    );
}

/**
 * The "tap to bring the keyboard back" icon: a keyboard outline with key dots and a tapping finger
 * with a ripple ring. Drawn around (0, 0); 52 x 24 logical px (fits the 30 px band under the floor).
 */
export function drawKeyboardHint(g: GameObjects.Graphics): void {
    const bodyLeft = -25;
    const bodyTop = -11;
    const bodyW = 38;
    const bodyH = 21;
    g.fillStyle(0x23324f, 1).fillRoundedRect(bodyLeft, bodyTop, bodyW, bodyH, 4);
    g.lineStyle(2, 0xffffff, 1).strokeRoundedRect(bodyLeft, bodyTop, bodyW, bodyH, 4);
    // Three rows of keys; the bottom row ends with a longer space bar.
    g.fillStyle(0xffffff, 0.9);
    for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < 5; col += 1) {
            g.fillRoundedRect(-21 + col * 6.5, -7.5 + row * 5.5, 4, 3, 1);
        }
    }
    for (let col = 0; col < 3; col += 1) {
        g.fillRoundedRect(-21 + col * 6.5, 3.5, 4, 3, 1);
    }
    g.fillRoundedRect(-1.5, 3.5, 11, 3, 1);
    // The tapping finger over the right edge, with a ripple ring around its tip.
    g.lineStyle(1.5, 0xffd166, 0.85).strokeCircle(17, 0, 7);
    g.fillStyle(0xffd166, 1).fillCircle(17, 0, 4);
    g.fillRoundedRect(14.5, 0, 5, 10, 2.2);
    g.fillEllipse(18, 8, 11, 8);
    g.lineStyle(1.2, 0x101830, 1).strokeCircle(17, 0, 4);
}

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and too small to read.
 * It shows a phone with a turning arrow and no text. Its listener is removed on Scene shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly bg: GameObjects.Rectangle;
    private readonly layer: GameObjects.Container;
    private readonly icon: GameObjects.Graphics;
    private reported = false;

    /** `onChange` runs whenever the notice appears or disappears (and once at construction). */
    constructor(
        private readonly scene: Scene,
        private readonly onChange?: (active: boolean) => void,
    ) {
        // Runs past every edge so a camera shake still running when it appears never uncovers one.
        this.bg = scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.92);
        this.icon = scene.add.graphics();
        drawRotateIcon(this.icon, 0, 0);
        this.layer = scene.add.container(0, 0, [this.bg, this.icon]).setDepth(PROMPT_DEPTH).setVisible(false);
        this.bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
    }

    refresh(): void {
        const logical = logicalSize(this.scene);
        const { width, height } = logical;
        const bleed = 40;
        this.bg.setPosition(width / 2, height / 2).setSize(width + 2 * bleed, height + 2 * bleed);
        this.bg.input?.hitArea.setSize(width + 2 * bleed, height + 2 * bleed);
        this.icon.setPosition(width / 2, height / 2);
        const v = viewport(this.scene);
        const next = rotatePromptScale(v.width, v.height, logical) !== null;
        const changed = next !== this.active || !this.reported;
        this.active = next;
        this.layer.setVisible(next);
        // Only a real change (or the first report) reaches the Scene: a resize with no notice must not, say,
        // drop a button press that is in progress.
        if (changed) {
            this.reported = true;
            this.onChange?.(next);
        }
    }
}

/** Runs `handler` on an Enter key press (auto-repeat ignored). */
export function onEnter(scene: Scene, handler: () => void): void {
    const kb = scene.input.keyboard;
    if (!kb) return;
    const listener = (event: KeyboardEvent) => {
        if (!event.repeat) handler();
    };
    kb.on('keydown-ENTER', listener);
    scene.events.once('shutdown', () => kb.off('keydown-ENTER', listener));
}
