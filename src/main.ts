import './styles/tokens.css'
import './styles/base.css'
import { createGame } from './engine/state'
import { canPlay, topCard } from './engine/moves'

const game = createGame([
  { id: 'p1', name: 'Inder' },
  { id: 'p2', name: 'Bot 1' },
  { id: 'p3', name: 'Bot 2' },
])

console.log('Hands:', game.players.map((p) => `${p.name}: ${p.hand.length}`))
console.log('Starting card:', game.discardPile[0], '· colour:', game.currentColour)
console.log('Draw pile:', game.drawPile.length)

const me = game.players[0]
console.log('Top card:', topCard(game))
console.log('My hand:', me.hand)
console.log('I can play:', me.hand.filter((card) => canPlay(card, game)))