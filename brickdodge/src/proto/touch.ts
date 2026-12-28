import type { Input, Scene } from 'phaser';

// Thresholds in game pixels.
const DEAD_ZONE = 16;
const ANCHOR_REACH = 24;
const SWIPE_UP = 50;
const TAP_MS = 220;

interface Drag { id: number; anchorX: number; anchorY: number; startX: number; startY: number; x: number; moved: boolean }

// The first finger steers by dragging (swipe up or tap to jump); any further finger jumps at once.
export class TouchControls
{
    private drag: Drag | null = null;

    constructor (scene: Scene, private readonly jump: () => void)
    {
        scene.input.on('pointerdown', (p: Input.Pointer) => this.down(p));
        scene.input.on('pointermove', (p: Input.Pointer) => this.move(p));
        scene.input.on('pointerup', (p: Input.Pointer) => this.up(p));
        scene.input.on('pointerupoutside', (p: Input.Pointer) => this.up(p));
    }

    direction (): number
    {
        if (!this.drag) return 0;
        const dx = this.drag.x - this.drag.anchorX;
        return Math.abs(dx) < DEAD_ZONE ? 0 : Math.sign(dx);
    }

    reset ()
    {
        this.drag = null;
    }

    private down (p: Input.Pointer)
    {
        if (this.drag) this.jump();
        else this.drag = { id: p.id, anchorX: p.x, anchorY: p.y, startX: p.x, startY: p.y, x: p.x, moved: false };
    }

    private move (p: Input.Pointer)
    {
        const drag = this.drag;
        if (!drag || drag.id !== p.id) return;
        drag.x = p.x;
        // The anchor trails the finger so that reversing takes only a short drag.
        drag.anchorX = Math.max(p.x - ANCHOR_REACH, Math.min(p.x + ANCHOR_REACH, drag.anchorX));
        drag.anchorY = Math.max(drag.anchorY, p.y);
        if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > DEAD_ZONE) drag.moved = true;
        if (drag.anchorY - p.y > SWIPE_UP) {
            drag.anchorY = p.y;
            this.jump();
        }
    }

    private up (p: Input.Pointer)
    {
        const drag = this.drag;
        if (!drag || drag.id !== p.id) return;
        if (!drag.moved && p.upTime - p.downTime < TAP_MS) this.jump();
        this.drag = null;
    }
}
