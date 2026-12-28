// The AI paddle (pure; no Phaser).
import { PADDLE_SPEED, PADDLE_WIDTH, PADDLE_Y, SCREEN_WIDTH } from '../params';
import type { State } from './state';

/** The x of the topmost ball coming up towards the paddle, or the middle when there is none. */
export function paddleTarget(state: State): number {
    let target = SCREEN_WIDTH / 2;
    let top = Infinity;
    for (const b of state.balls) {
        if (b.wait <= 0 && b.vy < 0 && b.y > PADDLE_Y && b.y < top) {
            top = b.y;
            target = b.x;
        }
    }
    return target;
}

export function movePaddle(state: State, dt: number): void {
    const reach = PADDLE_SPEED * dt;
    const half = PADDLE_WIDTH / 2;
    const next = state.paddleX + Math.max(-reach, Math.min(reach, paddleTarget(state) - state.paddleX));
    state.paddleX = Math.max(half, Math.min(SCREEN_WIDTH - half, next));
}
