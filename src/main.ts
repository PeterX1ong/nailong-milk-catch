import Phaser from 'phaser'
import { TUNING } from './config/tuning'
import { GameScene } from './scenes/GameScene'

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: TUNING.width,
  height: TUNING.height,
  backgroundColor: '#bfe6ff',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3 },
  scene: [GameScene],
})
