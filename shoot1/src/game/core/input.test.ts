import { describe, expect, it } from 'vitest';
import { directionOfKey, JoystickInput, MoveKeys, TouchControls } from './input';
import { PLAYER_SPEED } from './constants';

const DEADZONE = 8;
const BASE_RADIUS = 56;

describe('MoveKeys', () => {
    it('moves on a fresh press and stops on release', () => {
        const keys = new MoveKeys();
        keys.keyDown('right', false);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED, y: 0 });
        keys.keyUp('right');
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
    });

    it('combines directions like the arrow keys did', () => {
        const keys = new MoveKeys();
        keys.keyDown('up', false);
        keys.keyDown('left', false);
        const v = keys.velocity(PLAYER_SPEED);
        expect(v.x).toBeCloseTo(-PLAYER_SPEED / Math.SQRT2, 9);
        expect(v.y).toBeCloseTo(-PLAYER_SPEED / Math.SQRT2, 9);
    });

    it('ignores an auto-repeat (a held key never presses a direction)', () => {
        const keys = new MoveKeys();
        keys.keyDown('left', true);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        keys.keyDown('left', false);
        keys.keyUp('left');
        keys.keyDown('left', true);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
    });

    it('drops every held direction on clear, and a repeat does not bring it back', () => {
        const keys = new MoveKeys();
        keys.keyDown('left', false);
        keys.keyDown('down', false);
        keys.clear();
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        keys.keyDown('left', true);
        keys.keyDown('down', true);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        keys.keyDown('down', false);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: PLAYER_SPEED });
    });

    it('reports each direction', () => {
        const keys = new MoveKeys();
        keys.keyDown('left', false);
        keys.keyDown('up', false);
        expect([keys.isDown('left'), keys.isDown('right'), keys.isDown('up'), keys.isDown('down')])
            .toEqual([true, false, true, false]);
    });
});

describe('JoystickInput', () => {
    it('is idle and still until a finger starts it', () => {
        const stick = new JoystickInput();
        expect(stick.active).toBe(false);
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(stick.move(1, 120, 120)).toBe(false);
    });

    it('steers with the drag of its own finger', () => {
        const stick = new JoystickInput();
        expect(stick.down(1, 100, 100)).toBe(true);
        expect(stick.pointerId).toBe(1);
        expect([stick.startX, stick.startY, stick.currentX, stick.currentY]).toEqual([100, 100, 100, 100]);
        expect(stick.move(1, 128, 100)).toBe(true);
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED / 2, y: 0 });
        expect(stick.move(1, 180, 100)).toBe(true); // past the rim, clamped to full speed
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED, y: 0 });
    });

    it('does not let a second finger take over while one steers', () => {
        const stick = new JoystickInput();
        stick.down(1, 100, 100);
        expect(stick.down(2, 200, 200)).toBe(false);
        expect(stick.move(2, 260, 200)).toBe(false);
        expect(stick.pointerId).toBe(1);
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
    });

    it('ends only on its own finger up, and ignores moves after that', () => {
        const stick = new JoystickInput();
        stick.down(1, 100, 100);
        stick.move(1, 130, 100);
        expect(stick.up(2)).toBe(false);
        expect(stick.up(1)).toBe(true);
        expect(stick.active).toBe(false);
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(stick.move(1, 150, 100)).toBe(false);
    });

    it('drops the drag on clear, and the old finger cannot steer again until a new down', () => {
        const stick = new JoystickInput();
        stick.down(1, 100, 100);
        stick.move(1, 140, 100);
        stick.clear();
        expect(stick.active).toBe(false);
        expect(stick.pointerId).toBe(-1);
        expect(stick.move(1, 150, 100)).toBe(false);
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(stick.down(2, 50, 50)).toBe(true);
        expect(stick.move(2, 130, 50)).toBe(true); // drag 80 (past the 56 rim): full speed
        expect(stick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED, y: 0 });
    });
});

describe('TouchControls', () => {
    it('starts a new round with no input: velocity 0, and a new touch is accepted', () => {
        const touch = new TouchControls();
        // the previous round ended with a finger steering the joystick and another holding BOMB
        expect(touch.joystick.down(1, 100, 100)).toBe(true);
        expect(touch.joystick.move(1, 180, 100)).toBe(true);
        touch.bombDown(2);
        expect(touch.joystick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED, y: 0 });

        touch.clear(); // the next round starts

        expect(touch.joystick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(touch.joystick.move(1, 150, 100)).toBe(false);
        expect(touch.bombUp(2)).toBe(false); // the old BOMB finger is gone
        expect(touch.joystick.down(3, 200, 200)).toBe(true);
        expect(touch.joystick.move(3, 260, 200)).toBe(true);
        expect(touch.joystick.velocity(DEADZONE, BASE_RADIUS, PLAYER_SPEED)).toEqual({ x: PLAYER_SPEED, y: 0 });
        touch.bombDown(4);
        expect(touch.bombUp(4)).toBe(true);
    });
});

describe('directionOfKey', () => {
    it('maps the arrow keys and WASD to the four directions, and nothing else', () => {
        expect([37, 65].map((c) => directionOfKey(c))).toEqual(['left', 'left']);
        expect([39, 68].map((c) => directionOfKey(c))).toEqual(['right', 'right']);
        expect([38, 87].map((c) => directionOfKey(c))).toEqual(['up', 'up']);
        expect([40, 83].map((c) => directionOfKey(c))).toEqual(['down', 'down']);
        expect([32, 13, 90].map((c) => directionOfKey(c))).toEqual([null, null, null]);
    });
});
