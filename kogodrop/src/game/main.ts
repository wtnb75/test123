import { AUTO, Game, Scale, type Types } from 'phaser';
import { Boot } from './scenes/Boot';
import { Title } from './scenes/Title';
import { Game as MainGame } from './scenes/Game';
import { Result } from './scenes/Result';
import { Review } from './scenes/Review';
import { computeScreenSize } from './logic/screen';

// A first guess from the window (the parent element can't be measured before the game exists); the Title,
// Game and Result Scenes re-decide the size from the parent element when they start.
const initialSize = computeScreenSize(window.innerWidth, window.innerHeight);

const config: Types.Core.GameConfig = {
    type: AUTO,
    width: initialSize.width,
    height: initialSize.height,
    parent: 'game-container',
    backgroundColor: '#101820',
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH,
    },
    scene: [Boot, Title, MainGame, Result, Review],
};

const StartGame = (parent: string) => {
    return new Game({ ...config, parent });
};

export default StartGame;
