import { AUTO, Game, Scale, Types } from 'phaser';

import { computeScreenSize } from './logic/screen';
import { Game as MainGame } from './scenes/Game';
import { Result } from './scenes/Result';
import { Title } from './scenes/Title';

// Find out more information about the Game Config at:
// https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const createConfig = (parent: string): Types.Core.GameConfig => {
    // The logical size follows the viewport's aspect ratio (docs/spec.md "論理サイズ"); decided once at start.
    const element = document.getElementById(parent);
    const rect = element?.getBoundingClientRect();
    const size = rect && rect.width > 0 && rect.height > 0
        ? computeScreenSize(rect.width, rect.height)
        : computeScreenSize(window.innerWidth, window.innerHeight);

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
