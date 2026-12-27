import { inputToVelocity, joystickToVelocity, type Vec2 } from './physics';

// Player movement inputs (docs/spec/pause.md「入力の後始末」): the held direction keys and the
// virtual joystick's drag, without any Phaser objects. The Scene feeds them key and pointer events,
// and clears both when the auto-pause begins.

export type Direction = 'left' | 'right' | 'up' | 'down';

const DIRECTIONS: readonly Direction[] = ['left', 'right', 'up', 'down'];

/** DOM key codes of the direction keys: the arrow keys and WASD. */
export const DIRECTION_KEY_CODES: Readonly<Record<number, Direction>> = {
    37: 'left', 39: 'right', 38: 'up', 40: 'down',
    65: 'left', 68: 'right', 87: 'up', 83: 'down'
};

/** The direction of a movement key code, or null for any other key. */
export function directionOfKey(keyCode: number): Direction | null {
    return DIRECTION_KEY_CODES[keyCode] ?? null;
}

/**
 * The direction keys held for movement. A fresh press (not an auto-repeat) holds a direction and a
 * release lets it go. `clear()` drops every held direction (the pause began); after that an
 * auto-repeat of a key held through the pause does nothing, so the player moves only on a press
 * made again.
 */
export class MoveKeys {
    private readonly held: Record<Direction, boolean> = { left: false, right: false, up: false, down: false };

    keyDown(dir: Direction, repeat: boolean): void {
        if (!repeat) this.held[dir] = true;
    }

    keyUp(dir: Direction): void {
        this.held[dir] = false;
    }

    clear(): void {
        for (const dir of DIRECTIONS) this.held[dir] = false;
    }

    isDown(dir: Direction): boolean {
        return this.held[dir];
    }

    /** The player's velocity from the held directions (diagonal is normalised). */
    velocity(speed: number): Vec2 {
        return inputToVelocity(this.held.left, this.held.right, this.held.up, this.held.down, speed);
    }
}

/**
 * The virtual joystick's drag. Only the finger that started it steers; `clear()` drops the drag in
 * flight (the pause began), and that finger cannot steer again until it is lifted and put down
 * anew (a new pointer id starts a new drag).
 */
export class JoystickInput {
    active = false;
    pointerId = -1;
    startX = 0;
    startY = 0;
    currentX = 0;
    currentY = 0;

    /** A new touch at (x, y); false when another finger is already steering. */
    down(pointerId: number, x: number, y: number): boolean {
        if (this.active) return false;
        this.active = true;
        this.pointerId = pointerId;
        this.startX = x;
        this.startY = y;
        this.currentX = x;
        this.currentY = y;
        return true;
    }

    /** Moves the steering finger; false for any other finger or when idle or cleared. */
    move(pointerId: number, x: number, y: number): boolean {
        if (!this.active || pointerId !== this.pointerId) return false;
        this.currentX = x;
        this.currentY = y;
        return true;
    }

    /** Lifts the steering finger; true when it was steering (so the Scene returns the stick home). */
    up(pointerId: number): boolean {
        if (!this.active || pointerId !== this.pointerId) return false;
        this.clear();
        return true;
    }

    clear(): void {
        this.active = false;
        this.pointerId = -1;
        this.startX = 0;
        this.startY = 0;
        this.currentX = 0;
        this.currentY = 0;
    }

    /** The player's velocity from the drag (0 when idle or inside the dead zone). */
    velocity(deadzone: number, baseRadius: number, speed: number): Vec2 {
        if (!this.active) return { x: 0, y: 0 };
        return joystickToVelocity(
            this.currentX - this.startX, this.currentY - this.startY, deadzone, baseRadius, speed
        );
    }
}

/**
 * The virtual controller's touch state: the joystick drag and the finger on the BOMB button.
 * `clear()` empties both (the pause begins, or a new round starts), so the player stands still
 * and every finger has to touch down anew.
 */
export class TouchControls {
    readonly joystick = new JoystickInput();
    private bombPointerId = -1;

    /** A finger goes down on the BOMB button; it holds the button until it lifts (a newer touch replaces it). */
    bombDown(pointerId: number): void {
        this.bombPointerId = pointerId;
    }

    /** A finger lifts; true when it was the one holding the BOMB button. */
    bombUp(pointerId: number): boolean {
        if (pointerId !== this.bombPointerId) return false;
        this.bombPointerId = -1;
        return true;
    }

    clear(): void {
        this.joystick.clear();
        this.bombPointerId = -1;
    }
}
