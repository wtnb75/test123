// Ball speed, direction, walls, paddle returns and block breaking (pure; no Phaser).
import {
    BALL_ADD_EVERY,
    BALL_MAX,
    BALL_RADIUS,
    BALL_SPEED_GAIN,
    BALL_SPEED_MAX,
    BLOCK_BOTTOM,
    BLOCK_H,
    BLOCK_W,
    LAUNCH_OFFSET,
    MAX_BOUNCE_ANGLE,
    MIN_HORIZONTAL_RATIO,
    MIN_VERTICAL_RATIO,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
    PADDLE_Y,
    SCREEN_WIDTH,
} from '../params';
import { hitBlock, isStanding, type Block } from './blocks';
import { blocksTop, stageAimRate, stageBallCount, stageBallSpeed } from './stages';
import { waitingBall, type Ball, type Rng, type State } from './state';

/** Ball speed in px/s on a stage, `time` seconds after entering it. */
export function ballSpeed(stage: number, time: number): number {
    return Math.min(BALL_SPEED_MAX, stageBallSpeed(stage) + BALL_SPEED_GAIN * time);
}

/** Balls in play on a stage, `time` seconds after entering it. */
export function ballCount(stage: number, time: number): number {
    return Math.min(BALL_MAX, stageBallCount(stage) + Math.floor(time / BALL_ADD_EVERY));
}

/** Sets the ball's speed, keeping its direction away from near-horizontal and near-vertical loops. */
export function steer(ball: Ball, vx: number, vy: number, speed: number): void {
    const length = Math.hypot(vx, vy) || 1;
    const maxX = Math.sqrt(1 - MIN_VERTICAL_RATIO ** 2);
    const fx = Math.min(maxX, Math.max(MIN_HORIZONTAL_RATIO, Math.abs(vx) / length));
    ball.vx = (vx < 0 ? -1 : 1) * fx * speed;
    ball.vy = (vy < 0 ? -1 : 1) * Math.sqrt(1 - fx * fx) * speed;
}

const clampAngle = (angle: number): number => Math.max(-MAX_BOUNCE_ANGLE, Math.min(MAX_BOUNCE_ANGLE, angle));

/** Sends the ball downwards; `angle` is measured from straight down, positive to the right. */
function sendDown(ball: Ball, angle: number, speed: number): void {
    steer(ball, Math.sin(angle), Math.cos(angle), speed);
}

function serve(ball: Ball, state: State, speed: number, rng: Rng): void {
    ball.x = state.paddleX;
    ball.y = PADDLE_Y + LAUNCH_OFFSET;
    sendDown(ball, (rng() * 2 - 1) * MAX_BOUNCE_ANGLE, speed);
}

function returnFromPaddle(ball: Ball, state: State, speed: number, rng: Rng): void {
    if (ball.vy >= 0) return;
    if (Math.abs(ball.y - PADDLE_Y) >= BALL_RADIUS + PADDLE_HEIGHT / 2) return;
    if (Math.abs(ball.x - state.paddleX) >= PADDLE_WIDTH / 2 + BALL_RADIUS) return;
    const offset = Math.max(-1, Math.min(1, (ball.x - state.paddleX) / (PADDLE_WIDTH / 2)));
    const angle =
        rng() < stageAimRate(state.stage)
            ? clampAngle(Math.atan2(state.player.x - ball.x, state.player.y - ball.y))
            : offset * MAX_BOUNCE_ANGLE;
    sendDown(ball, angle, speed);
}

function distanceToBlock(ball: Ball, row: number, col: number, gridTop: number): number {
    const left = col * BLOCK_W;
    const top = gridTop + row * BLOCK_H;
    return Math.hypot(
        ball.x - Math.max(left, Math.min(ball.x, left + BLOCK_W)),
        ball.y - Math.max(top, Math.min(ball.y, top + BLOCK_H)),
    );
}

/** Hits the single nearest standing block the ball touches (upper, then left on a tie) and turns the ball away. */
export function hitNearestBlock(ball: Ball, blocks: Block[][]): void {
    let bestRow = -1;
    let bestCol = -1;
    let best = BALL_RADIUS;
    const gridTop = blocksTop(blocks);
    for (let row = 0; row < blocks.length; row++) {
        for (let col = 0; col < blocks[row].length; col++) {
            if (!isStanding(blocks[row][col])) continue;
            const distance = distanceToBlock(ball, row, col, gridTop);
            if (distance < best) {
                best = distance;
                bestRow = row;
                bestCol = col;
            }
        }
    }
    if (bestRow < 0) return;
    hitBlock(blocks, bestRow, bestCol);
    const dx = ball.x - (bestCol + 0.5) * BLOCK_W;
    const dy = ball.y - (gridTop + (bestRow + 0.5) * BLOCK_H);
    if (Math.abs(dx) / BLOCK_W > Math.abs(dy) / BLOCK_H) ball.vx = Math.abs(ball.vx) * Math.sign(dx);
    else ball.vy = Math.abs(ball.vy) * (dy > 0 ? 1 : -1);
}

export function moveBall(ball: Ball, state: State, dt: number, rng: Rng): void {
    const speed = ballSpeed(state.stage, state.stageTime);
    if (ball.wait > 0) {
        ball.wait -= dt;
        if (ball.wait <= 0) serve(ball, state, speed, rng);
        return;
    }
    steer(ball, ball.vx, ball.vy, speed);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.x < BALL_RADIUS) {
        ball.x = BALL_RADIUS;
        ball.vx = Math.abs(ball.vx);
    } else if (ball.x > SCREEN_WIDTH - BALL_RADIUS) {
        ball.x = SCREEN_WIDTH - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx);
    }
    returnFromPaddle(ball, state, speed, rng);
    hitNearestBlock(ball, state.blocks);
    // A missed ball leaves through the open top; one through the floor is lost too.
    if (ball.y > BLOCK_BOTTOM + BALL_RADIUS || ball.y < -BALL_RADIUS) Object.assign(ball, waitingBall());
}
