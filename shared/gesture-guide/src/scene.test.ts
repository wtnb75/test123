import { describe, expect, it, vi } from 'vitest';
import { HAND_OUTLINE, HAND_PARTS, HAND_SHADOW_ALPHA, HAND_SHADOW_COLOR, HAND_SHADOW_OFFSET, handScale } from './hand';
import { GestureGuide, type GuideParams } from './guide';
import { addHand, createGestureGuideView } from './scene';

function fakeGraphics() {
    const g = {
        fillStyle: vi.fn(),
        fillRoundedRect: vi.fn(),
        lineStyle: vi.fn(),
        lineBetween: vi.fn(),
        fillTriangle: vi.fn(),
        strokeCircle: vi.fn(),
        clear: vi.fn(),
        destroy: vi.fn(),
        setPosition: vi.fn(),
        setAlpha: vi.fn(),
        setVisible: vi.fn(),
        setDepth: vi.fn(),
        setScrollFactor: vi.fn(),
    };
    g.lineStyle.mockReturnValue(g);
    g.fillStyle.mockReturnValue(g);
    g.setPosition.mockReturnValue(g);
    g.setAlpha.mockReturnValue(g);
    g.setVisible.mockReturnValue(g);
    g.setDepth.mockReturnValue(g);
    g.setScrollFactor.mockReturnValue(g);
    return g;
}

function fakeContainer() {
    const c = {
        setRotation: vi.fn(),
        setPosition: vi.fn(),
        setAlpha: vi.fn(),
        setVisible: vi.fn(),
        setDepth: vi.fn(),
        setScrollFactor: vi.fn(),
        destroy: vi.fn(),
    };
    c.setRotation.mockReturnValue(c);
    c.setPosition.mockReturnValue(c);
    c.setAlpha.mockReturnValue(c);
    c.setVisible.mockReturnValue(c);
    c.setDepth.mockReturnValue(c);
    c.setScrollFactor.mockReturnValue(c);
    return c;
}

function fakeScene() {
    const graphics: ReturnType<typeof fakeGraphics>[] = [];
    const containers: ReturnType<typeof fakeContainer>[] = [];
    const add = {
        graphics: vi.fn(() => {
            const g = fakeGraphics();
            graphics.push(g);
            return g;
        }),
        container: vi.fn(() => {
            const c = fakeContainer();
            containers.push(c);
            return c;
        }),
    };
    const layer = () => containers[containers.length - 1];
    return { scene: { add } as never, add, graphics, containers, layer };
}

const PARAMS: GuideParams = {
    timing: { dragMs: 1000, tapMs: 500, tapPeriodMs: 250, showMs: 4000, fadeMs: 400, maxAlpha: 0.5 },
    geometry: { slideHalf: 40, trackHalf: 80, ringMin: 10, ringMax: 30 },
    style: {
        pressDepth: 4,
        finger: { size: 12, angle: -Math.PI / 2, ring: 20, ringWidth: 3, ringAlpha: 0.8, alpha: 0.9 },
        track: { width: 5, alpha: 0.6, arrowAlpha: 0.8, arrowHead: 15, arrowHalf: 10 },
        tapRingWidth: 4,
        tapRingAlpha: 0.75,
        tapArrow: { offset: 30, lift: 6, head: 9, half: 7, stem: 18, width: 2 },
    },
};

describe('addHand', () => {
    it('draws the shadow, then the dark outline and the white fill with the scaled parts', () => {
        const { scene, add, graphics, containers } = fakeScene();

        const result = addHand(scene, 8);

        expect(result).toBe(containers[0]);
        expect(add.graphics).toHaveBeenCalledTimes(2);
        const [shadow, hand] = graphics;
        const scale = handScale(8);
        // Shadow: the parts in dark, offset towards the lower right.
        expect(shadow.fillStyle).toHaveBeenCalledTimes(1);
        expect(shadow.fillStyle).toHaveBeenCalledWith(HAND_SHADOW_COLOR, 1);
        expect(shadow.setAlpha).toHaveBeenCalledWith(HAND_SHADOW_ALPHA);
        expect(shadow.fillRoundedRect).toHaveBeenCalledTimes(HAND_PARTS.length);
        expect(shadow.fillRoundedRect).toHaveBeenNthCalledWith(
            1,
            HAND_PARTS[0].x * scale,
            HAND_PARTS[0].y * scale,
            HAND_PARTS[0].width * scale,
            HAND_PARTS[0].height * scale,
            HAND_PARTS[0].radius * scale,
        );
        expect(shadow.setPosition).toHaveBeenCalledWith(8 * HAND_SHADOW_OFFSET.x, 8 * HAND_SHADOW_OFFSET.y);
        // Outline first, then the fill over it, so the parts merge into one hand shape.
        expect(hand.fillStyle).toHaveBeenCalledTimes(2);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(1, 0x020617, 1);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(2, 0xffffff, 1);
        expect(hand.fillRoundedRect).toHaveBeenCalledTimes(HAND_PARTS.length * 2);
        expect(hand.fillRoundedRect).toHaveBeenNthCalledWith(
            1,
            (HAND_PARTS[0].x - HAND_OUTLINE) * scale,
            (HAND_PARTS[0].y - HAND_OUTLINE) * scale,
            (HAND_PARTS[0].width + HAND_OUTLINE * 2) * scale,
            (HAND_PARTS[0].height + HAND_OUTLINE * 2) * scale,
            (HAND_PARTS[0].radius + HAND_OUTLINE) * scale,
        );
        expect(hand.fillRoundedRect).toHaveBeenNthCalledWith(
            HAND_PARTS.length + 1,
            HAND_PARTS[0].x * scale,
            HAND_PARTS[0].y * scale,
            HAND_PARTS[0].width * scale,
            HAND_PARTS[0].height * scale,
            HAND_PARTS[0].radius * scale,
        );
        expect(add.container).toHaveBeenCalledWith(0, 0, [shadow, hand]);
        expect(containers[0].setRotation).toHaveBeenCalledWith(0);
    });

    it('takes the direction, colours and dropping the shadow', () => {
        const { scene, add, graphics, containers } = fakeScene();

        addHand(scene, 7, { angle: -Math.PI / 2, color: 0xffcc00, outline: 0x112233, shadow: false });

        expect(add.graphics).toHaveBeenCalledTimes(1);
        const [hand] = graphics;
        expect(add.container).toHaveBeenCalledWith(0, 0, [hand]);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(1, 0x112233, 1);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(2, 0xffcc00, 1);
        expect(containers[0].setRotation).toHaveBeenCalledWith(-Math.PI / 2);
    });

    it('uses the image origin for the fingertip and scales the parts with the size', () => {
        const small = fakeScene();
        addHand(small.scene, 4);
        const big = fakeScene();
        addHand(big.scene, 8);
        expect(big.add.container).toHaveBeenCalledWith(0, 0, expect.any(Array));
        const smallWidth = (small.graphics[0].fillRoundedRect.mock.calls[0] as number[])[2];
        const bigWidth = (big.graphics[0].fillRoundedRect.mock.calls[0] as number[])[2];
        expect(bigWidth).toBeCloseTo(2 * smallWidth, 12);
    });
});

describe('createGestureGuideView', () => {
    it('creates the marks layer and a hidden hand with the configured size and angle', () => {
        const { scene, add, graphics, containers } = fakeScene();

        const view = createGestureGuideView(scene, PARAMS);

        expect(view).toBeDefined();
        // Marks graphics, then the hand's shadow and body graphics, then the hand container.
        expect(graphics).toHaveLength(3);
        expect(containers).toHaveLength(1);
        expect(containers[0].setRotation).toHaveBeenCalledWith(-Math.PI / 2);
        expect(containers[0].setVisible).toHaveBeenCalledWith(false);
        expect(graphics[0].setDepth).not.toHaveBeenCalled();
        expect(graphics[0].setScrollFactor).not.toHaveBeenCalled();
        expect(add.container).toHaveBeenCalledTimes(1);
    });

    it('uses the default hand angle when none is configured', () => {
        const { scene, containers } = fakeScene();
        const params = JSON.parse(JSON.stringify(PARAMS)) as GuideParams;
        delete params.style.finger.angle;

        createGestureGuideView(scene, params, { depth: 62, fixed: true });

        expect(containers[0].setRotation).toHaveBeenCalledWith(0);
    });

    it('applies the draw order and keeps the guide fixed to the screen when asked', () => {
        const { scene, graphics, containers } = fakeScene();

        createGestureGuideView(scene, PARAMS, { depth: 62, fixed: true });

        expect(graphics[0].setDepth).toHaveBeenCalledWith(62);
        expect(graphics[0].setScrollFactor).toHaveBeenCalledWith(0);
        expect(containers[0].setDepth).toHaveBeenCalledWith(62);
        expect(containers[0].setScrollFactor).toHaveBeenCalledWith(0);
    });

    it('draws the drag marks and places the hand at the finger, then clears when hidden', () => {
        const { scene, graphics, containers } = fakeScene();
        const view = createGestureGuideView(scene, PARAMS);
        const g = graphics[0];
        const hand = containers[0];
        const guide = new GestureGuide(PARAMS);
        guide.advance(250);

        view.draw(guide, 100, 200);

        expect(g.clear).toHaveBeenCalledTimes(1);
        expect(hand.setVisible).toHaveBeenLastCalledWith(true);
        expect(g.lineStyle).toHaveBeenCalledWith(5, 0xffffff, 0.3);
        expect(g.lineBetween).toHaveBeenCalledWith(20, 200, 180, 200);
        expect(g.fillStyle).toHaveBeenCalledWith(0xffffff, 0.4);
        expect(g.fillTriangle).toHaveBeenCalledTimes(2);
        expect(g.lineStyle).toHaveBeenCalledWith(3, 0xffffff, 0.4);
        expect(g.strokeCircle).toHaveBeenCalledWith(140, 200, 20);
        expect(hand.setPosition).toHaveBeenCalledWith(140, 200);
        expect(hand.setAlpha).toHaveBeenCalledWith(0.45);
        expect(hand.setVisible).toHaveBeenLastCalledWith(true);

        guide.advance(4000);
        view.draw(guide, 100, 200);
        expect(g.clear).toHaveBeenCalledTimes(2);
        expect(hand.setVisible).toHaveBeenLastCalledWith(false);
    });

    it('draws the tap ring, the up arrow and the pressed hand in the tap phase', () => {
        const { scene, graphics, containers } = fakeScene();
        const view = createGestureGuideView(scene, PARAMS);
        const g = graphics[0];
        const hand = containers[0];
        const guide = new GestureGuide(PARAMS);
        guide.advance(1125);

        view.draw(guide, 100, 200);

        expect(g.lineStyle).toHaveBeenCalledWith(4, 0xffffff, 0.1875);
        expect(g.strokeCircle).toHaveBeenCalledWith(100, 200, 20);
        expect(g.lineStyle).toHaveBeenCalledWith(2, 0xffffff, 0.5);
        expect(g.lineBetween).toHaveBeenCalledWith(100, 182, 100, 164);
        expect(g.fillTriangle).toHaveBeenCalledWith(100, 155, 93, 164, 107, 164);
        expect(g.lineStyle).toHaveBeenCalledWith(3, 0xffffff, 0.4);
        expect(g.strokeCircle).toHaveBeenCalledWith(100, 204, 20);
        expect(hand.setPosition).toHaveBeenCalledWith(100, 204);
        expect(hand.setAlpha).toHaveBeenCalledWith(0.45);
    });

    it('hides on clear and destroys its objects on destroy', () => {
        const { scene, graphics, containers } = fakeScene();
        const view = createGestureGuideView(scene, PARAMS);

        view.clear();
        expect(graphics[0].clear).toHaveBeenCalledTimes(1);
        expect(containers[0].setVisible).toHaveBeenLastCalledWith(false);

        view.destroy();
        expect(graphics[0].destroy).toHaveBeenCalledTimes(1);
        expect(containers[0].destroy).toHaveBeenCalledTimes(1);
    });
});
