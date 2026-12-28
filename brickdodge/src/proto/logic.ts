import { PARAMS as P } from './params';

export interface Ball { x: number; y: number; vx: number; vy: number; wait: number; side: number; counted: boolean }
export interface Player { x: number; y: number; vy: number; onGround: boolean; jumping: boolean }
export type GameEvent = 'jump' | 'stomp' | 'stepOver';
export interface State {
    blocks: boolean[][];
    player: Player;
    balls: Ball[];
    paddleX: number;
    time: number;
    bonus: number;
    result: 'hit' | 'clear' | null;
}
export interface Input { left: boolean; right: boolean; jump: boolean }
export type Rng = () => number;

export const blockBottom = P.blockTop + P.rows * P.blockH;

export function createState(): State {
    return {
        blocks: Array.from({ length: P.rows }, () => Array.from({ length: P.cols }, () => true)),
        player: { x: P.width / 2, y: P.blockTop - P.playerH / 2, vy: 0, onGround: true, jumping: false },
        balls: Array.from({ length: P.ballStart }, () => waitingBall()),
        paddleX: P.width / 2,
        time: 0,
        bonus: 0,
        result: null,
    };
}

function waitingBall(): Ball {
    return { x: 0, y: 0, vx: 0, vy: 0, wait: P.respawnDelay, side: 0, counted: false };
}

export function ballSpeed(time: number): number {
    return Math.min(P.ballSpeedMax, P.ballSpeedStart + P.ballSpeedGain * time);
}

export function ballCount(time: number): number {
    return Math.min(P.ballMax, P.ballStart + Math.floor(time / P.ballAddEvery));
}

// Keeps the direction away from near-horizontal and near-vertical loops.
export function steer(vx: number, vy: number, speed: number): { vx: number; vy: number } {
    const length = Math.hypot(vx, vy) || 1;
    const maxX = Math.sqrt(1 - P.minVerticalRatio ** 2);
    const fx = Math.min(maxX, Math.max(P.minHorizontalRatio, Math.abs(vx) / length));
    return {
        vx: (vx < 0 ? -1 : 1) * fx * speed,
        vy: (vy < 0 ? -1 : 1) * Math.sqrt(1 - fx * fx) * speed,
    };
}

interface Rect { left: number; top: number; right: number; bottom: number }

function blockRect(row: number, col: number): Rect {
    const left = col * P.blockW;
    const top = P.blockTop + row * P.blockH;
    return { left, top, right: left + P.blockW, bottom: top + P.blockH };
}

function playerRect(p: Player): Rect {
    return { left: p.x - P.playerW / 2, top: p.y - P.playerH / 2, right: p.x + P.playerW / 2, bottom: p.y + P.playerH / 2 };
}

function circleDistance(x: number, y: number, r: Rect): number {
    return Math.hypot(x - Math.max(r.left, Math.min(x, r.right)), y - Math.max(r.top, Math.min(y, r.bottom)));
}

function overlappingBlocks(blocks: boolean[][], a: Rect): Rect[] {
    const found: Rect[] = [];
    blocks.forEach((line, row) => line.forEach((alive, col) => {
        const b = blockRect(row, col);
        if (alive && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
            found.push(b);
        }
    }));
    return found;
}

function movePlayer(state: State, input: Input, dt: number, events: GameEvent[]): void {
    const p = state.player;
    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const half = P.playerW / 2;
    p.x = Math.max(half, Math.min(P.width - half, p.x + direction * P.moveSpeed * dt));
    for (const b of overlappingBlocks(state.blocks, playerRect(p))) {
        if (direction > 0) p.x = Math.min(p.x, b.left - half);
        if (direction < 0) p.x = Math.max(p.x, b.right + half);
    }
    if (input.jump && p.onGround) {
        p.vy = -P.jumpVelocity;
        p.jumping = true;
        events.push('jump');
    }
    p.vy += P.gravity * dt;
    p.y += p.vy * dt;
    p.onGround = false;
    const hits = overlappingBlocks(state.blocks, playerRect(p));
    for (const b of hits) {
        if (p.vy > 0) {
            p.y = Math.min(p.y, b.top - P.playerH / 2);
            p.onGround = true;
        } else {
            p.y = Math.max(p.y, b.bottom + P.playerH / 2);
        }
    }
    if (hits.length > 0) p.vy = 0;
    if (p.onGround) p.jumping = false;
}

function launch(ball: Ball, state: State, speed: number, rng: Rng): void {
    const angle = (rng() * 2 - 1) * P.maxBounceAngle;
    ball.x = state.paddleX;
    ball.y = P.paddleY + P.paddleHeight;
    Object.assign(ball, steer(Math.sin(angle), Math.cos(angle), speed));
}

function bouncePaddle(ball: Ball, state: State, speed: number, rng: Rng): void {
    const offset = (ball.x - state.paddleX) / (P.paddleWidth / 2);
    let angle = Math.max(-1, Math.min(1, offset)) * P.maxBounceAngle;
    if (rng() < P.aimRate) {
        const aimed = Math.atan2(state.player.x - ball.x, state.player.y - ball.y);
        angle = Math.max(-P.maxBounceAngle, Math.min(P.maxBounceAngle, aimed));
    }
    Object.assign(ball, steer(Math.sin(angle), Math.cos(angle), speed));
}

// Breaks the single nearest block the ball touches and reflects off it.
function hitBlock(ball: Ball, blocks: boolean[][]): void {
    let best: { row: number; col: number; distance: number } | null = null;
    for (let row = 0; row < P.rows; row++) {
        for (let col = 0; col < P.cols; col++) {
            if (!blocks[row][col]) continue;
            const distance = circleDistance(ball.x, ball.y, blockRect(row, col));
            if (distance < P.ballRadius && (!best || distance < best.distance)) best = { row, col, distance };
        }
    }
    if (!best) return;
    const r = blockRect(best.row, best.col);
    blocks[best.row][best.col] = false;
    const dx = ball.x - (r.left + r.right) / 2;
    const dy = ball.y - (r.top + r.bottom) / 2;
    if (Math.abs(dx) / P.blockW > Math.abs(dy) / P.blockH) {
        ball.vx = Math.abs(ball.vx) * Math.sign(dx || 1);
    } else {
        ball.vy = Math.abs(ball.vy) * Math.sign(dy || -1);
    }
}

function moveBall(ball: Ball, state: State, dt: number, rng: Rng): void {
    const speed = ballSpeed(state.time);
    if (ball.wait > 0) {
        ball.wait -= dt;
        if (ball.wait <= 0) launch(ball, state, speed, rng);
        return;
    }
    Object.assign(ball, steer(ball.vx, ball.vy, speed));
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const r = P.ballRadius;
    if (ball.x < r) { ball.x = r; ball.vx = Math.abs(ball.vx); }
    if (ball.x > P.width - r) { ball.x = P.width - r; ball.vx = -Math.abs(ball.vx); }
    const onPaddle = Math.abs(ball.y - P.paddleY) < r + P.paddleHeight / 2
        && Math.abs(ball.x - state.paddleX) < P.paddleWidth / 2 + r;
    if (ball.vy < 0 && onPaddle) bouncePaddle(ball, state, speed, rng);
    hitBlock(ball, state.blocks);
    if (ball.y > blockBottom + r || ball.y < -r) Object.assign(ball, waitingBall());
}

function movePaddle(state: State, dt: number): void {
    const rising = state.balls.filter((b) => b.wait <= 0 && b.vy < 0 && b.y > P.paddleY);
    const target = rising.length > 0 ? rising.reduce((a, b) => (b.y < a.y ? b : a)).x : P.width / 2;
    const step = P.paddleSpeed * dt;
    const half = P.paddleWidth / 2;
    const next = state.paddleX + Math.max(-step, Math.min(step, target - state.paddleX));
    state.paddleX = Math.max(half, Math.min(P.width - half, next));
}

// A ball met by the feet while airborne is kicked back down instead of ending the run.
function stomp(ball: Ball, p: Player): boolean {
    const feet = p.y + P.playerH / 2;
    if (p.onGround || ball.y < feet - P.stompTolerance || p.vy <= ball.vy) return false;
    ball.vy = Math.abs(ball.vy);
    ball.y = feet + P.ballRadius;
    p.vy = -P.stompBounce;
    p.jumping = true;
    return true;
}

// The ball passing under a jumping player, from one side to the other, without touching.
function steppedOver(ball: Ball, p: Player): boolean {
    const side = Math.sign(ball.x - p.x) || ball.side;
    const gap = ball.y - (p.y + P.playerH / 2);
    const crossed = ball.side !== 0 && side !== ball.side;
    ball.side = side;
    if (!p.jumping) {
        ball.counted = false;
        return false;
    }
    if (!crossed || ball.counted || gap <= 0 || gap > P.stepOverRange) return false;
    ball.counted = true;
    return true;
}

function touchBalls(state: State, events: GameEvent[]): void {
    for (const ball of state.balls) {
        if (ball.wait > 0) continue;
        if (circleDistance(ball.x, ball.y, playerRect(state.player)) < P.ballRadius) {
            if (stomp(ball, state.player)) events.push('stomp');
            else state.result = 'hit';
        } else if (steppedOver(ball, state.player)) {
            state.bonus += P.stepOverBonus;
            events.push('stepOver');
        }
    }
}

// Shorter is better: every bonus second comes off the clock.
export function record(state: State): number {
    return Math.max(0, state.time - state.bonus);
}

export function step(state: State, input: Input, dt: number, rng: Rng): GameEvent[] {
    const events: GameEvent[] = [];
    if (state.result) return events;
    state.time += dt;
    while (state.balls.length < ballCount(state.time)) state.balls.push(waitingBall());
    movePlayer(state, input, dt, events);
    movePaddle(state, dt);
    for (const ball of state.balls) moveBall(ball, state, dt, rng);
    touchBalls(state, events);
    if (!state.result && playerRect(state.player).top > blockBottom) state.result = 'clear';
    return events;
}
