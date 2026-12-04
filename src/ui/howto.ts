import type { Card } from '../engine/cards'
import type { Rules } from '../engine/rules'
import { backHTML, cardHTML } from './cards'
import { el } from './dom'

// How to play · the basics on one tab, Rangla's own rules on the other
// Each rule is a small card picture and two or three short lines, so it scans instead of reads

type Tab = 'basics' | 'rangla'

interface Entry {
  key: string
  title: string
  text: string
  cards: Partial<Card>[] | 'back'
}

const BASICS: Entry[] = [
  { key: 'goal', title: 'The goal', text: 'Be the first to play every card in your hand.', cards: 'back' },
  {
    key: 'match',
    title: 'Matching',
    text: 'Play a card that matches the top card by colour, number or symbol. Nothing fits? Draw one.',
    cards: [{ kind: 'number', colour: 'teal', value: 4 }, { kind: 'number', colour: 'rani', value: 4 }],
  },
  { key: 'skip', title: 'Skip', text: 'The next player misses their turn.', cards: [{ kind: 'skip', colour: 'marigold' }] },
  { key: 'reverse', title: 'Reverse', text: 'Play changes direction · with two players it works like a skip.', cards: [{ kind: 'reverse', colour: 'indigo' }] },
  { key: 'draw2', title: '+2', text: 'The next player draws 2 and misses their turn.', cards: [{ kind: 'draw2', colour: 'rani' }] },
  { key: 'wild', title: 'Wild', text: 'Play it on anything and pick the next colour.', cards: [{ kind: 'wild' }] },
  { key: 'wild4', title: 'Wild +4', text: 'Pick the next colour · the next player draws 4 and misses their turn.', cards: [{ kind: 'wild4' }] },
  {
    key: 'last',
    title: 'Last card',
    text: 'Tap Last card when you’re down to one. If someone catches you first, you draw 2.',
    cards: [{ kind: 'number', colour: 'marigold', value: 9 }],
  },
  {
    key: 'points',
    title: 'Points games',
    text: 'The winner scores what everyone else is holding · numbers count their value, actions 20, wilds 50. Go out on an action card or a wild for a grand finish: double points.',
    cards: [{ kind: 'number', colour: 'teal', value: 7 }, { kind: 'skip', colour: 'indigo' }, { kind: 'wild' }],
  },
  {
    key: 'house',
    title: 'House rules',
    text: 'Stacking, 7 swaps · 0 passes, jump-in and challenging a +4 can be switched on before a game.',
    cards: [{ kind: 'number', colour: 'rani', value: 7 }, { kind: 'number', colour: 'teal', value: 0 }],
  },
]

const RANGLA: Entry[] = [
  {
    key: 'holi',
    title: 'Holi',
    text: 'A wild that picks the colour, then everyone passes one card to the next player at once.',
    cards: [{ kind: 'holi' }],
  },
  {
    key: 'daya',
    title: 'Daya (mercy)',
    text: 'Hold too many cards and you’re out of the round · your cards go back into the deck.',
    cards: 'back',
  },
  {
    key: 'fast',
    title: 'Fast table',
    text: 'Five seconds a turn. Run out of time and a bot makes your move.',
    cards: [{ kind: 'number', colour: 'marigold', value: 5 }],
  },
  {
    key: 'jodi',
    title: 'Jodi (2v2)',
    text: 'Teams of two, partners sit opposite. When one partner goes out, the jodi wins. Once a round, on your turn, you can pass one card to your partner.',
    cards: [{ kind: 'number', colour: 'rani', value: 2 }, { kind: 'number', colour: 'teal', value: 2 }],
  },
  {
    key: 'rangoli',
    title: 'Rangoli run',
    text: 'Play three or more same-colour numbers in a row at once · one end has to match the pile.',
    cards: [{ kind: 'number', colour: 'teal', value: 4 }, { kind: 'number', colour: 'teal', value: 5 }, { kind: 'number', colour: 'teal', value: 6 }],
  },
  {
    key: 'pairs',
    title: 'Pairs',
    text: 'Play two identical cards together and their effects add up · two skips skip two players.',
    cards: [{ kind: 'skip', colour: 'rani' }, { kind: 'skip', colour: 'rani' }],
  },
]

function pictureHTML(entry: Entry): string {
  if (entry.cards === 'back') return `<span class="howto__cards">${backHTML()}</span>`
  return `<span class="howto__cards">${entry.cards
    .map((c, i) => cardHTML({ id: -100 - i, kind: c.kind ?? 'number', colour: c.colour ?? null, value: c.value ?? null }))
    .join('')}</span>`
}

function listHTML(entries: Entry[]): string {
  return entries
    .map(
      (e) => `
      <li class="howto__item" data-rule="${e.key}">
        ${pictureHTML(e)}
        <span class="howto__text"><strong>${e.title}</strong><span>${e.text}</span></span>
      </li>`,
    )
    .join('')
}

// Opens the sheet · a rule key scrolls straight to that rule on the right tab
export function openHowTo(tab: Tab = 'basics', rule?: string): void {
  let current: Tab = RANGLA.some((e) => e.key === rule) ? 'rangla' : tab

  const sheet = el(`
    <div class="overlay" role="dialog" aria-modal="true" aria-label="How to play">
      <div class="sheet howto">
        <h2 class="sheet__title">How to play</h2>
        <div class="howto__tabs" role="tablist">
          <button class="howto__tab" role="tab" data-tab="basics">Basics</button>
          <button class="howto__tab" role="tab" data-tab="rangla">Rangla rules</button>
        </div>
        <ul class="howto__list" data-list></ul>
        <button class="btn btn--ghost" data-guided>Play the guided game</button>
        <button class="btn btn--primary" data-done>Got it</button>
      </div>
    </div>`)

  const render = () => {
    sheet.querySelectorAll<HTMLElement>('[data-tab]').forEach((t) => {
      const on = t.dataset.tab === current
      t.classList.toggle('is-on', on)
      t.setAttribute('aria-selected', String(on))
    })
    const list = sheet.querySelector<HTMLElement>('[data-list]')!
    list.innerHTML = listHTML(current === 'basics' ? BASICS : RANGLA)
    list.scrollTop = 0
  }

  const close = () => {
    window.removeEventListener('keydown', onKey)
    sheet.remove()
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
  }

  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target === sheet || target.closest('[data-done]')) return close()
    if (target.closest('[data-guided]')) {
      close()
      window.dispatchEvent(new Event('rangla-tutorial'))
      return
    }
    const tab = target.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined
    if (tab && tab !== current) {
      current = tab
      render()
    }
  })
  window.addEventListener('keydown', onKey)

  render()
  document.body.append(sheet)
  if (rule) {
    const item = sheet.querySelector<HTMLElement>(`[data-rule="${rule}"]`)
    item?.classList.add('is-focus')
    item?.scrollIntoView({ block: 'center' })
  }
}

// The Rangla rules switched on at a table, in the order they appear in How to play
export function activeRangla(rules: Rules, jodi: boolean): { key: string; short: string }[] {
  const on: { key: string; short: string }[] = []
  if (rules.holi) on.push({ key: 'holi', short: 'Holi' })
  if (jodi) on.push({ key: 'jodi', short: 'Jodi' })
  if (rules.daya) on.push({ key: 'daya', short: `Daya ${rules.daya}` })
  if (rules.fastTable) on.push({ key: 'fast', short: 'Fast' })
  if (rules.rangoli) on.push({ key: 'rangoli', short: 'Runs' })
  if (rules.pairs) on.push({ key: 'pairs', short: 'Pairs' })
  return on
}

// Words for a rule as it's set at this table · Daya names its limit
export function ruleEntry(key: string, rules?: Rules): { title: string; text: string; picture: string } | null {
  const entry = [...RANGLA, ...BASICS].find((e) => e.key === key)
  if (!entry) return null
  const title = key === 'daya' && rules?.daya ? `Daya · out at ${rules.daya}` : entry.title
  const text = key === 'daya' && rules?.daya ? `Hold ${rules.daya} cards and you’re out of the round · your cards go back into the deck.` : entry.text
  return { title, text, picture: pictureHTML(entry) }
}

// "At this table" · only the Rangla rules in play, with a way through to every rule
export function openTableRules(rules: Rules, jodi: boolean): void {
  const on = activeRangla(rules, jodi)
  if (!on.length) return openHowTo('basics')
  const sheet = el(`
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Rules at this table">
      <div class="sheet howto">
        <h2 class="sheet__title">At this table</h2>
        <p class="overlay__text">Classic rules, plus:</p>
        <ul class="howto__list">${on
          .map(({ key }) => {
            const e = ruleEntry(key, rules)!
            return `<li class="howto__item">${e.picture}<span class="howto__text"><strong>${e.title}</strong><span>${e.text}</span></span></li>`
          })
          .join('')}</ul>
        <button class="btn btn--ghost" data-all>All rules</button>
        <button class="btn btn--primary" data-done>Got it</button>
      </div>
    </div>`)
  const close = () => {
    window.removeEventListener('keydown', onKey)
    sheet.remove()
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
  }
  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target === sheet || target.closest('[data-done]')) return close()
    if (target.closest('[data-all]')) {
      close()
      openHowTo('rangla')
    }
  })
  window.addEventListener('keydown', onKey)
  document.body.append(sheet)
}
