import { AUTO, Game, Scale, Types } from 'phaser';

import { computeScreenSize } from './logic/screen';
import { Game as MainGame } from './scenes/Game';
import { Result } from './scenes/Result';
import { Title } from './scenes/Title';

// Find out more information about the Game Config at:
// https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
// The content box of #app (the padded wrapper, see scaffold/vite/safe-area.mjs); #game-container is an empty
// flex child with no size of its own, so it is not measured. Falls back to the window when unmeasured.
const measureArea = (parent: string): { width: number; height: number } => {
    const wrapper = document.getElementById(parent)?.parentElement;

    if (wrapper) {
        const style = getComputedStyle(wrapper);
        const width = wrapper.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
        const height = wrapper.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);

        if (width > 0 && height > 0) {
            return { width, height };
        }
    }

    return { width: window.innerWidth, height: window.innerHeight };
};

const createConfig = (parent: string): Types.Core.GameConfig => {
    // The logical size follows the viewport's aspect ratio (docs/spec.md "logical size"); decided once at start.
    const area = measureArea(parent);
    const size = computeScreenSize(area.width, area.height);

    return {
        type: AUTO,
        width: size.width,
        height: size.height,
        parent,
        backgroundColor: '#101820',
        scale: {
            mode: Scale.FIT,
            autoCenter: Scale.CENTER_BOTH
        },
        scene: [
            Title,
            MainGame
            ,
            Result
        ]
    };
};

const StartGame = (parent: string) => {
    return new Game(createConfig(parent));
}

export default StartGame;
