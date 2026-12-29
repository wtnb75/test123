import { AUTO, Game, Scale, Types } from 'phaser';
import { PARAMS } from './params';
import { ProtoScene } from './scene';

const config: Types.Core.GameConfig = {
    type: AUTO,
    width: PARAMS.width,
    height: PARAMS.height,
    parent: 'game-container',
    backgroundColor: '#1b1f2a',
    scale: { mode: Scale.FIT, autoCenter: Scale.CENTER_BOTH },
    scene: [ProtoScene],
};

const StartGame = (parent: string) => new Game({ ...config, parent });

export default StartGame;
