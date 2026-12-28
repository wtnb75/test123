// Keys and fingers turned into the game's input (pure; no Phaser, no DOM). Positions are logical px.
import { ANCHOR_REACH, DRAG_DEAD_ZONE, JUMP_BUFFER, SWIPE_UP, TAP_MS } from '../params';
import type { Input } from './state';

/** `KeyboardEvent.code` values that control the player. */
export type ControlKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'Space';

export function isControlKey(code: string): code is ControlKey {
    return code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ArrowUp' || code === 'Space';
}

interface PageKey {
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    target: unknown;
    code: string;
}

/** A key press that belongs to the browser or the page: a shortcut, or Enter on a focused link. */
export function isForPage(event: PageKey): boolean {
    const tag = (event.target as { tagName?: string } | null)?.tagName;
    return event.ctrlKey || event.metaKey || event.altKey || (tag === 'A' && event.code === 'Enter');
}

/** A mouse moving without its left button: a menu swallowed the release. */
export function releaseWasLost(event: { pointerType: string; buttons: number }): boolean {
    return event.pointerType === 'mouse' && (event.buttons & 1) === 0;
}

interface Drag {
    id: number;
    anchorX: number;
    anchorY: number;
    startX: number;
    startY: number;
    x: number;
    /** The farthest the finger got from where it went down. */
    travel: number;
    downAt: number;
}

export class Controls {
    private readonly keys = new Set<ControlKey>();
    /** The one finger that steers; later fingers only jump. */
    private drag: Drag | null = null;
    private buffer = 0;
    /** A jump key went down since the last step, even if it is already up again. */
    private jumpKeyPressed = false;

    keyDown(code: ControlKey): void {
        this.keys.add(code);
        if (code === 'Space' || code === 'ArrowUp') this.jumpKeyPressed = true;
    }

    keyUp(code: ControlKey): void {
        this.keys.delete(code);
    }

    pointerDown(id: number, x: number, y: number, now: number): void {
        if (this.drag && this.drag.id !== id) this.queueJump();
        else this.drag = { id, anchorX: x, anchorY: y, startX: x, startY: y, x, travel: 0, downAt: now };
    }

    pointerMove(id: number, x: number, y: number): void {
        const drag = this.drag;
        if (!drag || drag.id !== id) return;
        drag.x = x;
        // The anchor trails the finger so that reversing takes only a short drag.
        drag.anchorX = Math.max(x - ANCHOR_REACH, Math.min(x + ANCHOR_REACH, drag.anchorX));
        drag.anchorY = Math.max(drag.anchorY, y);
        drag.travel = Math.max(drag.travel, Math.hypot(x - drag.startX, y - drag.startY));
        if (drag.anchorY - y > SWIPE_UP) {
            drag.anchorY = y;
            this.queueJump();
        }
    }

    pointerUp(id: number, now: number): void {
        const drag = this.drag;
        if (!drag || drag.id !== id) return;
        if (drag.travel < DRAG_DEAD_ZONE && now - drag.downAt < TAP_MS) this.queueJump();
        this.drag = null;
    }

    /** The system took the finger away: no tap. */
    pointerCancel(id: number): void {
        if (this.drag?.id === id) this.drag = null;
    }

    /** macOS sends no keyup for a key let go while Cmd is down. */
    releaseKeys(): void {
        this.keys.clear();
    }

    reset(): void {
        this.keys.clear();
        this.drag = null;
        this.buffer = 0;
        this.jumpKeyPressed = false;
    }

    read(): Input {
        const offset = this.drag ? this.drag.x - this.drag.anchorX : 0;
        const drag = Math.abs(offset) < DRAG_DEAD_ZONE ? 0 : Math.sign(offset);
        return {
            left: this.keys.has('ArrowLeft') || drag < 0,
            right: this.keys.has('ArrowRight') || drag > 0,
            jump: this.keys.has('Space') || this.keys.has('ArrowUp') || this.jumpKeyPressed || this.buffer > 0,
        };
    }

    /** Called after each simulation step: ages the remembered tap or swipe and forgets a key that was read. */
    tick(dt: number): void {
        this.jumpKeyPressed = false;
        this.buffer = Math.max(0, this.buffer - dt);
    }

    /** The jump happened, so the remembered tap is used up. */
    consumeJump(): void {
        this.buffer = 0;
    }

    private queueJump(): void {
        this.buffer = JUMP_BUFFER;
    }
}
