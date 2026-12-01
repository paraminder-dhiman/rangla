import { REACTION_TEXT, type Reaction } from '../game/reactions'

// Reaction faces drawn in the same style as the avatars · cream shapes with little faces on a coloured disc,
// so they look the same on every phone instead of each phone's own emoji
const INK = '#17152B'
const CREAM = '#FBF6EC'
const TEAR = '#7FC4E8'

const eyesHappy = (y: number) =>
  `<path d="M14.6 ${y} q1.7 -2.2 3.4 0 M22 ${y} q1.7 -2.2 3.4 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`

const FACES: Record<'bravo' | 'laugh' | 'wow' | 'phew' | 'fire' | 'cry', string> = {
  // Beaming · closed happy eyes and a big open smile
  bravo: `<circle cx="20" cy="20" r="20" fill="#F4A51C"/><circle cx="20" cy="21" r="12" fill="${CREAM}"/>
    ${eyesHappy(19.5)}<path d="M15.2 23 h9.6 q-0.6 5.4 -4.8 5.4 q-4.2 0 -4.8 -5.4z" fill="${INK}"/>
    <path d="M7 9 l2.5 2.5 M33 9 l-2.5 2.5 M20 3.5 v3" stroke="${CREAM}" stroke-width="1.8" stroke-linecap="round"/>`,
  // Laughing · squeezed eyes, wide mouth and two happy tears
  laugh: `<circle cx="20" cy="20" r="20" fill="#D6336C"/><path d="M20 7.5 L33 31 H7 Z" fill="${CREAM}" stroke="${CREAM}" stroke-linejoin="round"/>
    <path d="M15 20.6 l2.6 1.4 l-2.6 1.4 M25 20.6 l-2.6 1.4 l2.6 1.4" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16 25.2 h8 q-0.6 4.2 -4 4.2 q-3.4 0 -4 -4.2z" fill="${INK}"/>
    <path d="M11.8 22 q-1.6 2.4 0 3.4 q1.6 -1 0 -3.4z M28.2 22 q-1.6 2.4 0 3.4 q1.6 -1 0 -3.4z" fill="${TEAR}"/>`,
  // Surprised · wide round eyes and a little o
  wow: `<circle cx="20" cy="20" r="20" fill="#0F7F74"/><rect x="9" y="10" width="22" height="22" rx="2" fill="${CREAM}"/>
    <circle cx="16" cy="18.4" r="2.1" fill="${INK}"/><circle cx="24" cy="18.4" r="2.1" fill="${INK}"/>
    <circle cx="20" cy="25.4" r="2.3" fill="none" stroke="${INK}" stroke-width="1.6"/>`,
  // Relieved · a smile and a bead of sweat
  phew: `<circle cx="20" cy="20" r="20" fill="#5559C0"/><path d="M20 6.5 L33.5 20.5 L20 34.5 L6.5 20.5 Z" fill="${CREAM}"/>
    ${eyesHappy(19.4)}<path d="M17.2 23 q2.8 2.6 5.6 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M28.6 9.5 q-2.6 3.6 0 5 q2.6 -1.4 0 -5z" fill="${TEAR}"/>`,
  // On fire · a cheerful little flame
  fire: `<circle cx="20" cy="20" r="20" fill="#E07A5F"/>
    <path d="M20 6.5 C27 13 30.5 18.5 28.5 25 C27 30 23.8 33 20 33 C16.2 33 13 30 11.6 25.5 C10.6 21.5 12.6 17.4 15.8 15.2 C15.8 18.2 17.2 20.2 18.8 21.2 C18.2 16.2 18.8 11 20 6.5 Z" fill="${CREAM}"/>
    <path d="M20 19.5 C23.6 23 24.8 26 23.8 28.4 C23 30.2 21.6 31.2 20 31.2 C18.4 31.2 17 30.2 16.4 28.4 C15.8 26 17.2 22.6 20 19.5 Z" fill="#F4A51C"/>
    <circle cx="18.3" cy="26" r="1.1" fill="${INK}"/><circle cx="21.7" cy="26" r="1.1" fill="${INK}"/>`,
  // Crying · shut eyes, a wobbly frown and streams of tears
  cry: `<circle cx="20" cy="20" r="20" fill="#4A90B8"/><circle cx="20" cy="21" r="12" fill="${CREAM}"/>
    <path d="M14.6 18.6 q1.7 2 3.4 0 M22 18.6 q1.7 2 3.4 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M17 27 q3 -2.8 6 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M16.3 21 v7.5 M23.7 21 v7.5" stroke="${TEAR}" stroke-width="2" stroke-linecap="round"/>`,
}

export function reactionHTML(reaction: Reaction): string {
  if (reaction in FACES) {
    const face = FACES[reaction as keyof typeof FACES]
    return `<svg class="reaction reaction--face" viewBox="0 0 40 40" role="img" aria-label="${REACTION_TEXT[reaction]}">${face}</svg>`
  }
  return `<span class="reaction reaction--phrase">${REACTION_TEXT[reaction]}</span>`
}
