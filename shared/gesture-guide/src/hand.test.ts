import { describe, expect, it } from 'vitest';
import {
    HAND_DESIGN_LENGTH,
    HAND_LENGTH_RATIO,
    HAND_OUTLINE,
    HAND_PARTS,
    HAND_SHADOW_OFFSET,
    handBounds,
    handScale,
} from './hand';

describe('the hand shape', () => {
    it('starts with the index finger at the fingertip, centred on x = 0', () => {
        expect(HAND_DESIGN_LENGTH).toBe(108);
        expect(HAND_OUTLINE).toBe(4);
        expect(HAND_LENGTH_RATIO).toBe(4);
        expect(HAND_PARTS[0]).toEqual({ x: -12, y: 0, width: 24, height: 66, radius: 12 });
        const [index] = HAND_PARTS;
        expect(index.x + index.width / 2).toBe(0);
        expect(index.y).toBe(0);
    });

    it('has the marumatch parts: index finger, two more fingers, thumb and palm', () => {
        expect(HAND_PARTS).toHaveLength(5);
        for (const part of HAND_PARTS) {
            expect(part.width).toBeGreaterThan(0);
            expect(part.height).toBeGreaterThan(0);
            expect(part.radius).toBeGreaterThan(0);
            expect(part.radius).toBeLessThanOrEqual(Math.min(part.width, part.height) / 2);
        }
        // The palm is the lowest and widest part of the hand.
        const palm = HAND_PARTS[4];
        expect(palm.x).toBe(-12);
        expect(palm.y + palm.height).toBe(HAND_DESIGN_LENGTH);
    });

    it('scales linearly with the size (4 × size from the fingertip to the bottom of the palm)', () => {
        expect(handScale(HAND_DESIGN_LENGTH)).toBe(HAND_LENGTH_RATIO);
        expect(handScale(0)).toBe(0);
        expect(handScale(16)).toBeCloseTo(handScale(8) * 2, 12);
        expect(handScale(8)).toBeCloseTo(32 / HAND_DESIGN_LENGTH, 12);
    });

    it('bounds include the outline and stay inside the 4.3 × size footprint the games reserve', () => {
        for (const size of [7, 8, 12]) {
            const bounds = handBounds(size);
            expect(bounds.minY).toBeLessThan(0);
            expect(bounds.maxY).toBeGreaterThan(0);
            expect(bounds.maxY - bounds.minY).toBeLessThanOrEqual(4.3 * size);
            expect(bounds.maxX - bounds.minX).toBeLessThanOrEqual(4.3 * size);
            expect(bounds.minX).toBeLessThan(0);
            expect(bounds.maxX).toBeGreaterThan(0);
        }
        const zero = handBounds(0);
        expect(zero.maxX).toBe(0);
        expect(zero.maxY).toBe(0);
        expect(zero.minX).toBeCloseTo(0, 12);
        expect(zero.minY).toBeCloseTo(0, 12);
        const bounds = handBounds(8);
        const scale = handScale(8);
        expect(bounds.minX).toBeCloseTo(-(30 + HAND_OUTLINE) * scale, 12);
        expect(bounds.maxX).toBeCloseTo((48 + HAND_OUTLINE) * scale, 12);
        expect(bounds.minY).toBeCloseTo(-HAND_OUTLINE * scale, 12);
        expect(bounds.maxY).toBeCloseTo((HAND_DESIGN_LENGTH + HAND_OUTLINE) * scale, 12);
    });

    it('offsets the shadow towards the lower right', () => {
        expect(HAND_SHADOW_OFFSET.x).toBeGreaterThan(0);
        expect(HAND_SHADOW_OFFSET.y).toBeGreaterThan(0);
    });
});
