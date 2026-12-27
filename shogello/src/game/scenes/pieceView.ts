// Drawing of a piece or a stone, shared by the Game and Review boards.
import type { GameObjects } from 'phaser';
import type { Piece } from '../logic/board';
import { PIECE_SIZE, STONE_BORDER } from '../params';
import { COLOR } from './ui';

const KANJI: Record<string, readonly [string, string]> = {
    K: ['王', '王'],
    R: ['飛', '竜'],
    B: ['角', '馬'],
    G: ['金', '金'],
    S: ['銀', '全'],
    N: ['桂', '圭'],
    L: ['香', '杏'],
    P: ['歩', 'と'],
};

const PIECE_HALF = PIECE_SIZE / 2;
// A stone's outer size (border included) is PIECE_SIZE, like a piece's picture.
const STONE_RADIUS = PIECE_SIZE / 2 - STONE_BORDER / 2;

/** Draws a piece (or a stone) centred at (cx, cy) on `g`; its kanji goes on `label`. */
export function paintPiece(
    g: GameObjects.Graphics,
    label: GameObjects.Text,
    p: Piece,
    cx: number,
    cy: number,
): void {
    g.fillStyle(p.owner === 0 ? COLOR.player : COLOR.cpu, 1);
    if (p.kind === 'O') {
        g.fillCircle(cx, cy, STONE_RADIUS);
        g.lineStyle(STONE_BORDER, 0xffffff, 1);
        g.strokeCircle(cx, cy, STONE_RADIUS);
        label.setVisible(false);
        return;
    }
    g.fillRoundedRect(cx - PIECE_HALF, cy - PIECE_HALF, PIECE_HALF * 2, PIECE_HALF * 2, 6);
    label
        .setText(KANJI[p.kind][p.promoted ? 1 : 0])
        .setColor(p.promoted ? '#ffd0d0' : '#ffffff')
        .setAngle(p.owner === 0 ? 0 : 180)
        .setVisible(true);
}
