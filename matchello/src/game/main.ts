import { AUTO, Game, Scale, Types } from 'phaser';
import { computeScreenSize } from './logic/layout';
import { Play } from './scenes/Play';
import { Title } from './scenes/Title';
import { BG_COLOR } from './scenes/ui';

const StartGame = (parent: string) => {
    // A first guess from the window; each Scene re-decides the size from the parent element.
    const size = computeScreenSize(window.innerWidth, window.innerHeight);
    const config: Types.Core.GameConfig = {
        type: AUTO,
        width: size.width,
        height: size.height,
        parent,
        backgroundColor: BG_COLOR,
        scale: {
            mode: Scale.FIT,
            autoCenter: Scale.CENTER_BOTH,
        },
        scene: [Title, Play],
    };
    return new Game(config);
};

export default StartGame;
