import { Scale, type GameObjects, type Input, type Scene } from 'phaser';
import {
    BALL_RADIUS,
    BOSS_HP,
    BUTTON_HEIGHT,
    BUTTON_WIDTH,
    COMBO_MAX_TIER,
    ENEMY_HEIGHT,
    ENEMY_WIDTH,
    FIELD_TOP,
    FRAME_WIDTH,
    HUD_FONT_SIZE,
    ITEM_SIZE,
    OBSTACLE_HEIGHT,
    OBSTACLE_WIDTH,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
    ROTATE_ICON,
    SCREEN_HEIGHT_MAX,
    SHAKE_INTENSITY,
} from '../params';
import { computeScreenSize, rotatePromptScale, type ScreenSize } from '../logic/screen';
import { BestStore } from 'best-store';
import { GAME_ID } from '../logic/best';
import { tierColor } from '../logic/combo';
import type { Enemy } from '../logic/formation';
import type { ItemKind } from '../logic/items';

export const UI_FONT = 'sans-serif';
/** Left and right margin of the HUD row. */
export const HUD_MARGIN = 16;
export const BG_COLOR = 0x101828;
/** The enemy red: enemy shots and the danger line. */
export const ENEMY_RED = 0xff4a4a;
/** The playfield frame: light grey, clearly apart from the background, balls and enemies. */
export const FRAME_COLOR = 0xc0c8d6;
/**
 * How far edge-to-edge drawings (walls, the red overlay) run past the canvas: more than a camera shake can
 * move them (SHAKE_INTENSITY of the tallest logical screen), plus a margin.
 */
export const SHAKE_BLEED = Math.ceil(SHAKE_INTENSITY * SCREEN_HEIGHT_MAX) + 8;
/** The HUD row sits centred in the strip above the top frame line. */
export const HUD_Y = Math.round((FIELD_TOP - FRAME_WIDTH) / 2); // centre line of the strip, rounded

/** Draw order, back to front (docs/spec.md "Draw order"). */
export const DEPTH = {
    frame: 5,
    danger: 7,
    aim: 8,
    obstacle: 9,
    formation: 10,
    paddle: 20,
    enemyBall: 30,
    myBall: 40,
    item: 42,
    effect: 45,
    pop: 50,
    damage: 55,
    hud: 60,
    center: 70,
    pause: 80,
    prompt: 100,
} as const;

export const TEX = {
    paddle: 'paddle',
    obstacle: 'obstacle',
    enemy: 'enemy',
    tough: 'tough',
    toughHit: 'toughHit',
    sniper: 'sniper',
    enemyBall: 'eball',
    myBall: 'mball',
    itemWide: 'iwide',
    itemLife: 'ilife',
} as const;

/** Texture key of an own ball at `tier` (tier 1 keeps the base key). */
export const myBallTexture = (tier: number): string => (tier <= 1 ? TEX.myBall : `${TEX.myBall}${tier}`);

/** Texture key of an item (docs/spec/items.md). */
export const itemTexture = (kind: ItemKind): string => (kind === 'wide' ? TEX.itemWide : TEX.itemLife);

/** One store for the whole page, so the in-memory fallback survives Scene changes. */
export const bestStore = new BestStore(GAME_ID);

/** The area Scale.FIT fits the canvas into (the parent element), so checks match the real scale. */
const viewport = (scene: Scene): ScreenSize => ({
    width: scene.scale.parentSize.width,
    height: scene.scale.parentSize.height,
});

/** Logical size the current viewport asks for. */
const targetScreenSize = (scene: Scene): ScreenSize => {
    const v = viewport(scene);
    return computeScreenSize(v.width, v.height);
};

const differsFromCanvas = (scene: Scene, size: ScreenSize): boolean =>
    size.width !== scene.scale.gameSize.width || size.height !== scene.scale.gameSize.height;

/** Whether the logical size the viewport asks for differs from the canvas. */
export function screenSizeChanged(scene: Scene): boolean {
    return differsFromCanvas(scene, targetScreenSize(scene));
}

/** Logical size for the current viewport; switches the canvas to it when different. Returns the size in use. */
export function applyScreenSize(scene: Scene): ScreenSize {
    const size = targetScreenSize(scene);
    if (differsFromCanvas(scene, size)) scene.scale.setGameSize(size.width, size.height);
    return size;
}

/** Pixel-art invader, 11 x 8 cells, filling the enemy's hit rectangle. */
const INVADER = [
    '..X.....X..',
    '...X...X...',
    '..XXXXXXX..',
    '.XX.XXX.XX.',
    'XXXXXXXXXXX',
    'X.XXXXXXX.X',
    'X.X.....X.X',
    '...XX.XX...',
];

/** Tough: an armoured block, pale and cracked once it has one hit left. */
const TOUGH = [
    '.XXXXXXXXX.',
    'XXXXXXXXXXX',
    'XX..XXX..XX',
    'XX..XXX..XX',
    'XXXXXXXXXXX',
    'XXXXXXXXXXX',
    'XXX.....XXX',
    'XX.......XX',
];
const TOUGH_HIT = [
    '.XXXX.XXXX.',
    'XXXX.XXXXXX',
    'XX..X.X..XX',
    'XX..XX...XX',
    'XXXXX.XXXXX',
    'XXXX.XXXXXX',
    'XXX.....XXX',
    'XX.......XX',
];
/** Sniper: one big eye over a point aimed down. */
const SNIPER = [
    '...XXXXX...',
    '.XXXXXXXXX.',
    'XXX.....XXX',
    'XX..XXX..XX',
    'XXX.....XXX',
    '.XXXXXXXXX.',
    '...XXXXX...',
    '.....X.....',
];
const TOUGH_COLOR = 0x4f7dff;
const TOUGH_HIT_COLOR = 0xa9c1ff;
const SNIPER_COLOR = 0xffa226;

/** Obstacle block: warm stone, apart from the grey walls, the enemies and the red/coloured balls. */
const OBSTACLE_COLOR = 0x9c7b5a;
const OBSTACLE_TOP = 0xc4a582;
const OBSTACLE_BOTTOM = 0x6e5540;
const OBSTACLE_EDGE = 2; // px highlight and shadow bands

/**
 * Item badges (docs/spec/items.md): squares, so they are told apart from the round own balls and the red
 * enemy diamond by shape as well as colour. Wide is magenta with a white double arrow; life is white with a
 * rose-red plus.
 */
const ITEM_WIDE_BG = 0xff5ce1;
const ITEM_WIDE_ICON = 0xffffff;
const ITEM_LIFE_BG = 0xffffff;
const ITEM_LIFE_ICON = 0xff3d6e;

function drawItem(g: GameObjects.Graphics, kind: ItemKind): void {
    const s = ITEM_SIZE;
    if (kind === 'wide') {
        g.fillStyle(ITEM_WIDE_BG).fillRect(0, 0, s, s);
        g.fillStyle(ITEM_WIDE_ICON);
        g.fillRect(5, 10, s - 10, 4); // the stretched bar
        g.fillTriangle(1, 12, 6, 8, 6, 16); // left
        g.fillTriangle(s - 1, 12, s - 6, 8, s - 6, 16); // right
    } else {
        g.fillStyle(ITEM_LIFE_BG).fillRect(0, 0, s, s);
        g.fillStyle(ITEM_LIFE_ICON);
        g.fillRect(10, 4, 4, s - 8); // plus
        g.fillRect(4, 10, s - 8, 4);
    }
}

function drawObstacle(g: GameObjects.Graphics): void {
    g.fillStyle(OBSTACLE_COLOR).fillRect(0, 0, OBSTACLE_WIDTH, OBSTACLE_HEIGHT);
    g.fillStyle(OBSTACLE_TOP).fillRect(0, 0, OBSTACLE_WIDTH, OBSTACLE_EDGE);
    g.fillStyle(OBSTACLE_BOTTOM).fillRect(0, OBSTACLE_HEIGHT - OBSTACLE_EDGE, OBSTACLE_WIDTH, OBSTACLE_EDGE);
}

/** The boss: a purple invader inside a frame. */
const BOSS_COLOR = 0xb98cff;
const BOSS_FRAME_COLOR = 0xff8ae8;
const BOSS_FRAME = 3; // px

const bossTexture = (hp: number): string => `boss${hp}`;

/** Texture key of an enemy by kind; the boss's and a tough one's show the hits left (a fallen one's is whole). */
export function enemyTexture(e: Enemy): string {
    switch (e.kind) {
        case 'boss':
            return bossTexture(e.hp!);
        case 'tough':
            return e.hp === 1 ? TEX.toughHit : TEX.tough;
        case 'sniper':
            return TEX.sniper;
        default:
            return TEX.enemy;
    }
}

/** The boss's frame in BOSS_HP parts from the left; only the first `hp` of them are left. */
function drawBoss(g: GameObjects.Graphics, hp: number): void {
    drawInvader(g, BOSS_COLOR, BOSS_FRAME + 2, BOSS_FRAME + 1);
    const part = ENEMY_WIDTH / BOSS_HP;
    g.fillStyle(BOSS_FRAME_COLOR);
    for (let i = 0; i < hp; i++) {
        g.fillRect(i * part, 0, part, BOSS_FRAME);
        g.fillRect(i * part, ENEMY_HEIGHT - BOSS_FRAME, part, BOSS_FRAME);
    }
    g.fillRect(0, 0, BOSS_FRAME, ENEMY_HEIGHT);
    if (hp === BOSS_HP) g.fillRect(ENEMY_WIDTH - BOSS_FRAME, 0, BOSS_FRAME, ENEMY_HEIGHT);
}

function drawInvader(g: GameObjects.Graphics, color = 0x7cd35a, insetX = 0, insetY = 0, art = INVADER): void {
    const cw = (ENEMY_WIDTH - 2 * insetX) / art[0].length;
    const ch = (ENEMY_HEIGHT - 2 * insetY) / art.length;
    g.fillStyle(color);
    art.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
            if (row[c] === 'X') g.fillRect(insetX + c * cw, insetY + r * ch, Math.ceil(cw), Math.ceil(ch));
        }
    });
}

export function makeTextures(scene: Scene): void {
    if (scene.textures.exists(TEX.paddle)) return;
    const g = scene.add.graphics();
    const r = BALL_RADIUS;
    g.fillStyle(0xffffff).fillRect(0, 0, PADDLE_WIDTH, PADDLE_HEIGHT);
    g.generateTexture(TEX.paddle, PADDLE_WIDTH, PADDLE_HEIGHT);
    g.clear();
    drawObstacle(g);
    g.generateTexture(TEX.obstacle, OBSTACLE_WIDTH, OBSTACLE_HEIGHT);
    g.clear();
    drawInvader(g);
    g.generateTexture(TEX.enemy, ENEMY_WIDTH, ENEMY_HEIGHT);
    g.clear();
    for (const [key, color, art] of [
        [TEX.tough, TOUGH_COLOR, TOUGH],
        [TEX.toughHit, TOUGH_HIT_COLOR, TOUGH_HIT],
        [TEX.sniper, SNIPER_COLOR, SNIPER],
    ] as const) {
        drawInvader(g, color, 0, 0, art);
        g.generateTexture(key, ENEMY_WIDTH, ENEMY_HEIGHT);
        g.clear();
    }
    for (let hp = 1; hp <= BOSS_HP; hp++) {
        drawBoss(g, hp);
        g.generateTexture(bossTexture(hp), ENEMY_WIDTH, ENEMY_HEIGHT);
        g.clear();
    }
    // Enemy shot: red diamond. Own ball: light-blue circle.
    g.fillStyle(ENEMY_RED);
    g.fillTriangle(r, 0, 2 * r, r, 0, r);
    g.fillTriangle(0, r, 2 * r, r, r, 2 * r);
    g.generateTexture(TEX.enemyBall, 2 * r, 2 * r);
    g.clear();
    for (let tier = 1; tier <= COMBO_MAX_TIER; tier++) {
        g.fillStyle(tierColor(tier)).fillCircle(r, r, r);
        g.generateTexture(myBallTexture(tier), 2 * r, 2 * r);
        g.clear();
    }
    drawItem(g, 'wide');
    g.generateTexture(TEX.itemWide, ITEM_SIZE, ITEM_SIZE);
    g.clear();
    drawItem(g, 'life');
    g.generateTexture(TEX.itemLife, ITEM_SIZE, ITEM_SIZE);
    g.clear();
    g.destroy();
}

export const addLabel = (scene: Scene, x: number, y: number, text: string, size: number, color = '#ffffff') =>
    scene.add.text(x, y, text, { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' }).setOrigin(0.5);

/**
 * A button that fires when pressed and released on it (sliding off and back before releasing still counts).
 * A finger already down when the Scene started (one that was steering the paddle) never pressed it here, so
 * releasing it does nothing.
 */
export function addButton(scene: Scene, x: number, y: number, label: string, onPress: () => void, accepting: () => boolean = () => true): GameObjects.Rectangle {
    const box = scene.add
        .rectangle(x, y, BUTTON_WIDTH, BUTTON_HEIGHT, 0x2f6fd6)
        .setStrokeStyle(3, 0xffffff)
        .setInteractive({ useHandCursor: true });
    addLabel(scene, x, y, label, HUD_FONT_SIZE);
    // The pointer (finger or mouse) that pressed this button; -1 when none.
    let armedBy = -1;
    box.on('pointerdown', (p: Input.Pointer) => {
        if (accepting()) armedBy = p.id;
    });
    // That same pointer released anywhere else, on the canvas or off it: forget the press. Other fingers
    // lifting don't count. Phaser emits the button's own pointerup before the scene-level one.
    const disarm = (p: Input.Pointer) => {
        if (p.id === armedBy) armedBy = -1;
    };
    scene.input.on('pointerup', disarm);
    scene.input.on('pointerupoutside', disarm);
    scene.events.once('shutdown', () => {
        scene.input.off('pointerup', disarm);
        scene.input.off('pointerupoutside', disarm);
    });
    box.on('pointerup', (p: Input.Pointer) => {
        if (p.id !== armedBy) return;
        armedBy = -1;
        // A touch the OS cancelled (a gesture, an incoming call) arrives as an up event too: not a release.
        if (!p.wasCanceled) onPress();
    });
    return box;
}

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and too small to read.
 * Its listener is removed on Scene shutdown.
 */
/** A phone with a turning arrow: the rotate notice's icon (no text). */
export function drawRotateIcon(g: GameObjects.Graphics, x: number, y: number): void {
    const { phoneWidth, phoneHeight, phoneRadius, stroke, arrowRadius, arrowHead } = ROTATE_ICON;
    g.lineStyle(stroke, 0xffffff, 1).strokeRoundedRect(x - phoneWidth / 2, y - phoneHeight / 2, phoneWidth, phoneHeight, phoneRadius);
    // The home bar near the bottom of the phone.
    g.lineStyle(stroke * 0.6, 0xffffff, 1).lineBetween(x - 18, y + phoneHeight / 2 - 24, x + 18, y + phoneHeight / 2 - 24);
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
        tx + ux * arrowHead, ty + uy * arrowHead,
        baseX + nx * arrowHead, baseY + ny * arrowHead,
        baseX - nx * arrowHead, baseY - ny * arrowHead,
    );
}

/** A play triangle in a circle: resume from pause (no text). */
export function drawPlayIcon(g: GameObjects.Graphics, x: number, y: number, radius: number): void {
    g.lineStyle(4, 0xffffff, 1).strokeCircle(x, y, radius);
    g.fillStyle(0xffffff, 1).fillTriangle(
        x - radius * 0.35, y - radius * 0.5,
        x - radius * 0.35, y + radius * 0.5,
        x + radius * 0.55, y,
    );
}

/**
 * Full-screen rotate notice, shown while the viewport is landscape and too small to read. It shows a phone
 * with a turning arrow and no text. Its listener is removed on Scene shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly layer: GameObjects.Container;

    constructor(private readonly scene: Scene) {
        const { width, height } = scene.scale.gameSize;
        // Runs SHAKE_BLEED past every edge so a camera shake still running when it appears never uncovers an edge.
        const bg = scene.add.rectangle(width / 2, height / 2, width + 2 * SHAKE_BLEED, height + 2 * SHAKE_BLEED, 0x000000, 0.92);
        const icon = scene.add.graphics();
        drawRotateIcon(icon, width / 2, height / 2);
        this.layer = scene.add.container(0, 0, [bg, icon]).setDepth(DEPTH.prompt).setVisible(false);
        bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
    }

    refresh(): void {
        const v = viewport(this.scene);
        const next = rotatePromptScale(v.width, v.height, this.scene.scale.gameSize) !== null;
        if (next === this.active) return;
        this.active = next;
        this.layer.setVisible(next);
    }
}
