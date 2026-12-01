import './styles/tokens.css'
import './styles/base.css'
import { createGame } from './engine/state'
import { canPlay, drawAndPass, playCard, topCard, callLastCard, catchPlayer } from './engine/moves'

const game = createGame([
    { id: 'p1', name: 'Inder' },
    { id: 'p2', name: 'Bot 1' },
    { id: 'p3', name: 'Bot 2' },
])

console.log('Hands:', game.players.map((p) => `${p.name}: ${p.hand.length}`))
console.log('Starting card:', game.discardPile[0], '· colour:', game.currentColour)
console.log('Draw pile:', game.drawPile.length)

let turns = 0
let catches = 0
while (!game.winner && turns < 1000) {
  const player = game.players[game.turn]
  const card = player.hand.find((c) => canPlay(c, game))

  if (card) {
    if (player.hand.length === 2 && player.id !== 'p3') callLastCard(game, player.id)
    const result = playCard(game, player.id, card.id, 'teal')
    if (!result.ok) console.warn(result.reason)
  } else {
    drawAndPass(game, player.id)
  }

  if (game.catchable) {
    const caught = game.catchable
    catchPlayer(game, caught === 'p1' ? 'p2' : 'p1')
    catches++
    console.log('Caught', caught, '· now holds', game.players.find((p) => p.id === caught)!.hand.length)
  }
  turns++
}
console.log('Catches:', catches)