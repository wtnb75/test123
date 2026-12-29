import { describe, expect, it, vi } from 'vitest';
import { SceneExit } from './scene';

const fakeScene = () => ({ scene: { start: vi.fn() } });

describe('SceneExit', () => {
    it('starts the Scene with the data, passing an empty object when none is given', () => {
        const first = fakeScene();
        const second = fakeScene();

        new SceneExit(first).to('Result', { score: 3 });
        new SceneExit(second).to('Title');

        expect(first.scene.start).toHaveBeenCalledWith('Result', { score: 3 });
        expect(second.scene.start).toHaveBeenCalledWith('Title', {});
    });

    it('ignores a second exit', () => {
        const scene = fakeScene();
        const exit = new SceneExit(scene);

        exit.to('Game');
        exit.to('Title');

        expect(scene.scene.start).toHaveBeenCalledTimes(1);
        expect(scene.scene.start).toHaveBeenCalledWith('Game', {});
    });

    it('reports leaving only after an exit', () => {
        const exit = new SceneExit(fakeScene());

        expect(exit.leaving).toBe(false);
        exit.to('Game');
        expect(exit.leaving).toBe(true);
    });
});
