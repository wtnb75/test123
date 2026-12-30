// Player movement and collisions with the blocks (pure; no Phaser).
import { BLOCK_H, BLOCK_W, GRAVITY, JUMP_VELOCITY, MOVE_SPEED, PLAYER_H, PLAYER_W, SCREEN_WIDTH } from '../params';
import { isStanding, type Block } from './blocks';
import { blocksTop } from './stages';
import type { GameEvent, Input, Player, State } from './state';

/** Calls `visit` with the edges of every standing block the player overlaps. Returns whether there was any. */
function eachOverlap(
    blocks: Block[][],
    p: Player,
    visit: (left: number, top: number) => void,
): boolean {
    const left = p.x - PLAYER_W / 2;
    const top = p.y - PLAYER_H / 2;
    const right = left + PLAYER_W;
    const bottom = top + PLAYER_H;
    let hit = false;
    const gridTop = blocksTop(blocks);
    for (let row = 0; row < blocks.length; row++) {
        const blockTop = gridTop + row * BLOCK_H;
        if (bottom <= blockTop || top >= blockTop + BLOCK_H) continue;
        for (let col = 0; col < blocks[row].length; col++) {
            const blockLeft = col * BLOCK_W;
            if (!isStanding(blocks[row][col]) || right <= blockLeft || left >= blockLeft + BLOCK_W) continue;
            hit = true;
            visit(blockLeft, blockTop);
        }
    }
    return hit;
}

function moveSideways(state: State, direction: number, dt: number): void {
    const p = state.player;
    const half = PLAYER_W / 2;
    p.x = Math.max(half, Math.min(SCREEN_WIDTH - half, p.x + direction * MOVE_SPEED * dt));
    if (direction === 0) return;
    eachOverlap(state.blocks, p, (left) => {
        p.x = direction > 0 ? Math.min(p.x, left - half) : Math.max(p.x, left + BLOCK_W + half);
    });
}

function moveVertically(state: State, dt: number): void {
    const p = state.player;
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;
    p.onGround = false;
    const falling = p.vy > 0;
    const hit = eachOverlap(state.blocks, p, (_left, top) => {
        if (falling) {
            p.y = Math.min(p.y, top - PLAYER_H / 2);
            p.onGround = true;
        } else {
            p.y = Math.max(p.y, top + BLOCK_H + PLAYER_H / 2);
        }
    });
    if (hit) p.vy = 0;
    if (p.onGround) p.jumping = false;
}

export function movePlayer(state: State, input: Input, dt: number, events: GameEvent[]): void {
    const p = state.player;
    moveSideways(state, (input.right ? 1 : 0) - (input.left ? 1 : 0), dt);
    if (input.jump && p.onGround) {
        p.vy = -JUMP_VELOCITY;
        p.jumping = true;
        events.push('jump');
    }
    moveVertically(state, dt);
}
