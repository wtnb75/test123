// What happens between the player and the balls: stomp, miss and step-over (pure; no Phaser).
import { BALL_RADIUS, PLAYER_H, PLAYER_W, STEP_OVER_RANGE, STOMP_BOUNCE, STOMP_TOLERANCE } from '../params';
import type { Ball, GameEvent, Player, State } from './state';

export function touches(ball: Ball, p: Player): boolean {
    const dx = Math.max(0, Math.abs(ball.x - p.x) - PLAYER_W / 2);
    const dy = Math.max(0, Math.abs(ball.y - p.y) - PLAYER_H / 2);
    return Math.hypot(dx, dy) < BALL_RADIUS;
}

/** A touching ball met by the feet of an airborne player, who is moving towards it. */
export function isStomp(ball: Ball, p: Player): boolean {
    const feet = p.y + PLAYER_H / 2;
    return !p.onGround && ball.y > feet - STOMP_TOLERANCE && p.vy > ball.vy;
}

/** Updates which side the ball is on and tells whether it just passed under a jumping player. */
export function steppedOver(ball: Ball, p: Player): boolean {
    const previous = ball.side;
    ball.side = Math.sign(ball.x - p.x) || previous;
    if (!p.jumping) {
        ball.counted = false;
        ball.stomped = false;
        return false;
    }
    const depth = ball.y - (p.y + PLAYER_H / 2);
    const crossed = previous !== 0 && ball.side !== previous;
    if (!crossed || ball.counted || ball.stomped || depth <= 0 || depth > STEP_OVER_RANGE) return false;
    ball.counted = true;
    return true;
}

/**
 * Every touching ball is judged against the player as it was before any bounce. One miss ends the run, and nothing
 * else in that step counts, so the order of the balls never changes the score.
 */
export function resolveContacts(state: State, events: GameEvent[]): void {
    const p = state.player;
    const inPlay = state.balls.filter((ball) => ball.wait <= 0);
    if (inPlay.some((ball) => touches(ball, p) && !isStomp(ball, p))) {
        state.result = 'hit';
        return;
    }
    const stomped: Ball[] = [];
    for (const ball of inPlay) {
        if (touches(ball, p)) {
            stomped.push(ball);
        } else if (steppedOver(ball, p)) {
            state.stepOvers += 1;
            events.push('stepOver');
        }
    }
    if (stomped.length === 0) return;
    for (const ball of stomped) {
        ball.vy = Math.abs(ball.vy);
        ball.y = p.y + PLAYER_H / 2 + BALL_RADIUS;
        ball.stomped = true;
        state.stomps += 1;
        events.push('stomp');
    }
    p.vy = -STOMP_BOUNCE;
    p.jumping = true;
}
