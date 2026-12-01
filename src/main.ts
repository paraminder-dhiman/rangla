import './styles/tokens.css'
import './styles/base.css'
import { buildDeck } from './engine/cards'
import { shuffle } from './engine/random'

const deck = buildDeck()
console.log('Cards in deck:', deck.length)

const shuffled = shuffle(deck)
console.log('Shuffled top 5:', shuffled.slice(0, 5))
console.log('Still', shuffled.length, '· original untouched:', deck[0].id === 0)