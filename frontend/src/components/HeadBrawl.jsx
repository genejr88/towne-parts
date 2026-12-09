import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fightClassLabel } from '@/lib/fightClasses'
import { ArenaBackdrop, Sparks, ComicBurst, HealSparkles, BuffRing, Dust, KoStars, Confetti, Vitali, BRAWL_ART_CSS } from './BrawlArt'

// Easter egg on the ATF TV (tap the disco ball 3 times): two random crew heads go head to head with
// whatever's lying around a body shop. Every roll (who goes first, which item, hit/miss/crit,
// damage) comes from crypto.getRandomValues, so nobody's rigged it. Pure time waster.

const HP = 100
const TURN_MS = 1400

// Every item is equally likely to come up. dmg = [min, max]; heal items give HP back instead.
const ITEMS = [
  { name: 'rubber mallet', icon: '🔨', dmg: [8, 14], verb: 'bonks {d} with a rubber mallet' },
  { name: 'slide hammer', icon: '⚒️', dmg: [6, 18], verb: 'yanks {d} with a slide hammer' },
  { name: 'DA sander', icon: '🌀', dmg: [7, 13], verb: 'takes a DA sander to {d}' },
  { name: 'spray gun', icon: '🎨', dmg: [5, 12], verb: 'lays a wet coat of clear on {d}' },
  { name: 'Bondo spreader', icon: '🧈', dmg: [4, 10], verb: 'slaps a skim of Bondo on {d}' },
  { name: 'glue puller', icon: '🧲', dmg: [6, 12], verb: 'glue-tab pulls {d}' },
  { name: 'heat gun', icon: '🔥', dmg: [8, 15], verb: 'blasts {d} with the heat gun' },
  { name: 'spot welder', icon: '⚡', dmg: [10, 20], verb: 'spot-welds {d}' },
  { name: 'plasma cutter', icon: '✂️', dmg: [12, 22], verb: 'plasma-cuts {d}' },
  { name: 'air chisel', icon: '🛠️', dmg: [9, 17], verb: 'goes at {d} with the air chisel' },
  { name: 'frame machine', icon: '⛓️', dmg: [10, 18], verb: 'chains {d} to the frame machine and pulls' },
  { name: 'bumper cover', icon: '🚗', dmg: [7, 14], verb: 'swings a bumper cover at {d}' },
  { name: 'masking tape', icon: '🎞️', dmg: [3, 8], verb: 'masks {d} off head to toe' },
  { name: 'wrong Torx bit', icon: '🔩', dmg: [2, 6], verb: 'strips a Torx bit on {d}' },
  { name: 'buffer', icon: '💿', dmg: [6, 13], verb: 'buffs {d} with heavy compound' },
  { name: 'rivet gun', icon: '📌', dmg: [6, 12], verb: 'riveted {d} to a quarter panel' },
  { name: 'urethane gun', icon: '🪟', dmg: [5, 11], verb: 'glues {d} in like a windshield' },
  { name: 'airbag', icon: '💥', dmg: [15, 25], verb: 'sets off an airbag in {d}’s face' },
  { name: 'total loss', icon: '💸', dmg: [25, 35], verb: 'gets {d} declared a TOTAL LOSS' },
  { name: 'coffee', icon: '☕', heal: [8, 15], verb: 'grabs a coffee' },
  { name: 'lunch truck', icon: '🌯', heal: [10, 18], verb: 'hits the lunch truck' },
  { name: 'supplement', icon: '📄', heal: [12, 20], verb: 'gets a supplement approved' },
]
const MISS_ODDS = 0.15
const CRIT_ODDS = 0.1

// Rare move: the attacker calls in Greg Saunders, who fades in and slams down on the other fighter.
// "Reinspection" — always lands, always a critical. ~4% of turns, so it shows up in roughly
// every other fight.
const GREG_ODDS = 0.04
const GREG_DMG = [18, 26] // doubled, as a crit: 36–52
const GREG_PHOTO = '/brawl/greg.webp'
const GREG_MS = 2600 // the next turn waits for the slam to finish

// Very rare move: the attacker snitches to Paul (the boss), and Paul fires the other fighter on
// the spot. Instant death, no matter how much HP they had. ~1.5% of turns, so roughly one fight
// in six. The fire sequence runs ~4 s: alarm, Paul's entrance, pink slip, "YOU'RE FIRED!", gone.
const PAUL_ODDS = 0.015
const PAUL_PHOTO = '/brawl/paul.webp'
const FIRE_AT = 2.6 // s into the sequence when the slip lands and the fighter is gone

// Rare move: "7 Dents". The attacker calls in Vitali, who runs in, bends the other fighter over
// and hammers their rear bumper seven times. 7 hits of 3–6 (the champ buff applies; a shield
// only softens the first). ~3% of turns. Uses Vitali's headshot if he's on the crew with a photo.
const VITALI_ODDS = 0.03
const VITALI_HIT = [3, 6]
const VITALI_FIRST = 0.75 // s: the first strike lands
const VITALI_EVERY = 0.3 // s between strikes
const VITALI_REVEAL = VITALI_FIRST + 6 * VITALI_EVERY + 0.3 // HP drops just after the 7th dent
const VIT_DUR = 3.6 // s: Vitali's whole visit
// Rare move: "OUR OF STOCK" (shop inside joke, typo intentional). Mykola from parts checks the
// system and the other fighter is OUR OF STOCK: a big hit (crit-sized, the champ buff applies,
// a shield halves it), a box drops on them and they're on backorder, so they lose their next turn.
// Anyone can call him in (~3% of turns, never on Mykola himself); if Mykola is fighting, he uses
// it ~12% of his turns.
// Uses his crew headshot if he's on the crew with a photo, otherwise /brawl/mykola.webp.
const MYKOLA_ODDS = 0.03
const MYKOLA_SELF_ODDS = 0.12
const MYKOLA_DMG = [15, 20] // doubled: 30–40
const MYKOLA_MS = 2800 // the next turn waits for the stamp
const MYKOLA_PHOTO = '/brawl/mykola.webp' // used unless his crew headshot is set
const isMykola = (name) => /^mykola/i.test(name || '')
const STRIKES = Array.from({ length: 7 }, (_, j) => VITALI_FIRST + j * VITALI_EVERY)
// The target bends over (rear toward Vitali) and jolts on every strike. s = 1 when Vitali is on the left.
const bendKeyframes = (name, s) => {
  const bend = 65 * s
  const rest = `transform: rotate(${bend}deg) translateY(10%)`
  let k = `0% { transform: none } 14% { ${rest} } `
  for (const t of STRIKES) {
    const p = (t / VIT_DUR) * 100
    k += `${p.toFixed(1)}% { transform: rotate(${bend + 12 * s}deg) translate(${9 * s}%, 12%) scale(1.05, .92) } ${(p + 3).toFixed(1)}% { ${rest} } `
  }
  return `@keyframes ${name} { ${k} 88% { ${rest} } 100% { transform: none } }`
}

// Signature moves by job title (picked per tech in Admin → Technicians). When a fighter has a
// title, CLASS_MOVE_ODDS of their turns are one of these instead of a shop item. They never miss.
//   hit: damage · multi: several small hits · stun: damage + target loses their next turn
//   drain: damage, and the attacker heals half of it · shield: next hit taken is halved
//   focus: the attacker's next attack is a guaranteed critical · heal: HP back
const CLASS_MOVE_ODDS = 0.22
const CLASS_MOVES = {
  body: [
    { name: 'Panel Beater', icon: '🔨', type: 'multi', hits: 3, dmg: [4, 8], verb: 'hammers out {d} like a door ding' },
    { name: 'Pull & Weld', icon: '🧲', type: 'hit', dmg: [14, 22], verb: 'pulls {d} straight and welds them in place' },
  ],
  paint: [
    { name: 'Overspray', icon: '🌫️', type: 'stun', dmg: [6, 10], verb: 'fogs {d} in overspray', stunned: 'is still wiping overspray out of their eyes' },
    { name: 'Triple Clear', icon: '✨', type: 'shield', verb: 'lays down three coats of clear. Shiny AND protected' },
  ],
  prep: [
    { name: 'Block Sand', icon: '🧱', type: 'multi', hits: 3, dmg: [3, 7], verb: 'block-sands {d} down to bare metal' },
    { name: 'Mask Job', icon: '🎞️', type: 'stun', dmg: [4, 8], verb: 'masks {d} up so tight they can’t move', stunned: 'is still taped to the booth wall' },
  ],
  frame: [
    { name: 'Three-Way Pull', icon: '⛓️', type: 'hit', dmg: [16, 24], verb: 'chains {d} to the rack and pulls three directions' },
    { name: 'Measure Twice', icon: '📐', type: 'focus', verb: 'measures twice… the next hit will be dead on spec' },
  ],
  mech: [
    { name: 'Impact Gun', icon: '🔧', type: 'multi', hits: 4, dmg: [2, 6], verb: 'BRRRRT. Impact-guns {d}' },
    { name: 'Check Engine Light', icon: '🚨', type: 'stun', dmg: [5, 9], verb: 'throws a check engine light on {d}', stunned: 'is still trying to clear the code' },
  ],
  detail: [
    { name: 'Clay Bar', icon: '🧽', type: 'drain', dmg: [8, 14], verb: 'clay-bars {d} and steals their shine' },
    { name: 'Ceramic Coat', icon: '💎', type: 'shield', verb: 'ceramic-coats themselves. Nothing sticks' },
  ],
  estimator: [
    { name: 'Supplement Approved', icon: '📑', type: 'heal', heal: [18, 26], verb: 'writes themselves a supplement and gets it approved' },
    { name: 'Written Off', icon: '🖊️', type: 'hit', dmg: [15, 24], verb: 'writes {d} off on the estimate' },
  ],
  parts: [
    { name: 'Wrong Part', icon: '📦', type: 'stun', dmg: [5, 9], verb: 'hands {d} the wrong part', stunned: 'is still on hold sending the wrong part back' },
    { name: 'Core Charge', icon: '💲', type: 'drain', dmg: [10, 16], verb: 'hits {d} with a core charge and pockets it' },
  ],
}

// The winner stays on as champ (saved on this TV) and the next fight is them vs a new challenger.
// Every win in a row adds a small buff, capped so a long streak can still be broken.
const CHAMP_KEY = 'atf-brawl-champ'
const BUFF_HP = 5 // extra max HP per win in a row
const BUFF_DMG = 0.05 // extra damage per win in a row (5%)
const BUFF_CAP = 4 // buff stops growing after 4 wins: +20 HP, +20% damage
const loadChamp = () => {
  try { const c = JSON.parse(localStorage.getItem(CHAMP_KEY)); return c?.name ? c : null } catch { return null }
}
const saveChamp = (c) => { try { c ? localStorage.setItem(CHAMP_KEY, JSON.stringify(c)) : localStorage.removeItem(CHAMP_KEY) } catch { /* private mode */ } }
const freshStatus = () => [{ stun: null, shield: false, focus: false }, { stun: null, shield: false, focus: false }]

// Truly random float in [0, 1)
function rand() {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] / 2 ** 32
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const roll = ([lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1))
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '?'

// The champ (if they're still on the crew) defends on the left against a random challenger
function pickFighters(crew, champName) {
  const pool = [...crew]
  if (pool.length < 2) pool.push({ name: 'The Frame Machine', photo: null })
  const ci = champName ? pool.findIndex((c) => c.name === champName) : -1
  const a = pool.splice(ci >= 0 ? ci : Math.floor(rand() * pool.length), 1)[0]
  const b = pool[Math.floor(rand() * pool.length)]
  return [a, b]
}

export default function HeadBrawl({ crew, onClose, Avatar }) {
  const [fighters, setFighters] = useState(() => pickFighters(crew, loadChamp()?.name))
  const fightersRef = useRef(fighters)
  fightersRef.current = fighters
  const [ranks, setRanks] = useState([{ streak: 0, stacks: 0 }, { streak: 0, stacks: 0 }]) // champ streak + buff, fixed per fight
  const [hp, setHp] = useState([HP, HP])
  const [turn, setTurn] = useState(null) // whose go it is (0 / 1); null = intro
  const [log, setLog] = useState([])
  const [fx, setFx] = useState(null) // { attacker, target, text, kind, key, banner }
  const [winner, setWinner] = useState(null)
  const [round, setRound] = useState(0) // bumps every new fight, so the fighters slide back in
  const vitaliPhoto = crew.find((c) => /^vitali/i.test(c.name || ''))?.photo || null
  const mykolaPhoto = crew.find((c) => isMykola(c.name))?.photo || MYKOLA_PHOTO
  const hpRef = useRef(hp)
  hpRef.current = hp
  const status = useRef(freshStatus()) // stun / shield / focus per fighter
  const pending = useRef(null) // the delayed "you're fired" reveal, cancelled on rematch / close
  useEffect(() => () => clearTimeout(pending.current), [])
  const maxHp = ranks.map((r) => HP + r.stacks * BUFF_HP)

  const start = useCallback((newFighters) => {
    clearTimeout(pending.current)
    const fs = newFighters || fightersRef.current
    if (newFighters) setFighters(newFighters)
    const champ = loadChamp()
    const r = fs.map((f) => (champ && f.name === champ.name ? { streak: champ.streak, stacks: Math.min(champ.streak, BUFF_CAP) } : { streak: 0, stacks: 0 }))
    setRanks(r)
    setHp(r.map((x) => HP + x.stacks * BUFF_HP))
    status.current = freshStatus()
    setLog([]); setFx(null); setWinner(null); setTurn(null); setRound((n) => n + 1)
    const t = setTimeout(() => setTurn(rand() < 0.5 ? 0 : 1), 1500)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => start(), [start])

  // Fight over: the winner becomes (or stays) champ on this TV
  const crown = (w, why) => {
    const l = 1 - w
    const wn = fighters[w].name, ln = fighters[l].name
    const champ = loadChamp()
    const streak = champ && champ.name === wn ? champ.streak + 1 : 1
    saveChamp({ name: wn, streak })
    setWinner(w)
    let belt
    if (champ && champ.name === ln) belt = `👑 ${first(wn)} ends ${first(ln)}’s ${champ.streak}-win streak and takes the belt!`
    else if (streak === 1) belt = `👑 ${first(wn)} is the new champ. Next challenger, step up.`
    else belt = `🔥 ${first(wn)} is on a ${streak}-win streak${streak <= BUFF_CAP ? ` (buff now +${Math.min(streak, BUFF_CAP) * BUFF_HP} HP, +${Math.round(Math.min(streak, BUFF_CAP) * BUFF_DMG * 100)}% dmg)` : ' (buff maxed out)'}`
    setLog((x) => [belt, ...why, ...x].slice(0, 7))
  }

  // One move per tick
  useEffect(() => {
    if (turn === null || turn < 0 || winner !== null) return
    const t = setTimeout(() => {
      const me = turn, them = 1 - turn
      const A = first(fighters[me].name), D = first(fighters[them].name)
      const st = status.current
      const key = Math.random()

      // Stunned last turn: lose this one
      if (st[me].stun) {
        const why = st[me].stun
        st[me].stun = null
        setFx({ attacker: me, target: me, text: '💫', kind: 'stunned', icon: null, key })
        setLog((l) => [`💫 ${A} ${why}… loses a turn`, ...l].slice(0, 7))
        setTurn(them)
        return
      }

      const mult = 1 + ranks[me].stacks * BUFF_DMG
      let shielded = false
      // Final damage for one blow: crit, champ buff, then the target's shield (used up by the hit)
      const blow = (base, crit) => {
        let d = Math.round(base * (crit ? 2 : 1) * mult)
        if (st[them].shield) { d = Math.ceil(d / 2); st[them].shield = false; shielded = true }
        return d
      }
      const takeFocus = () => { const f = st[me].focus; st[me].focus = false; return f }

      const paul = rand() < PAUL_ODDS
      const greg = !paul && rand() < GREG_ODDS
      const moves = CLASS_MOVES[fighters[me].title]
      const vitali = !paul && !greg && rand() < VITALI_ODDS
      const selfMykola = isMykola(fighters[me].name)
      const mykola = !paul && !greg && !vitali && !isMykola(fighters[them].name) && rand() < (selfMykola ? MYKOLA_SELF_ODDS : MYKOLA_ODDS)
      const special = !paul && !greg && !vitali && !mykola && moves && rand() < CLASS_MOVE_ODDS ? pick(moves) : null
      const item = paul ? { icon: '🐀' } : greg ? { icon: '📋' } : vitali ? { icon: '🔨' } : mykola ? { icon: '📦' } : special || pick(ITEMS)
      const next = [...hpRef.current]
      let line, kind, text, target = them, banner = null, hits = null
      const shieldNote = () => (shielded ? ` (🛡️ halved)` : '')
      if (paul) {
        next[them] = 0
        kind = 'paul'; text = 'FIRED'
        line = `🐀 ${A} snitches to Paul…`
      } else if (greg) {
        const dmg = Math.round(roll(GREG_DMG) * 2 * mult) // Greg ignores shields: it's a reinspection
        next[them] = Math.max(0, next[them] - dmg)
        kind = 'greg'; text = `-${dmg}`
        line = `📋 ${A} calls in Greg Saunders… REINSPECTION! CRITICAL on ${D} (−${dmg})`
      } else if (vitali) {
        hits = STRIKES.map((_, j) => blow(roll(VITALI_HIT), false))
        const dmg = hits.reduce((a, b) => a + b, 0)
        next[them] = Math.max(0, next[them] - dmg)
        kind = 'vitali'; text = `-${dmg}`
        line = `🔨 ${A} calls in Vitali… 7 DENTS! He hammers ${D}’s rear bumper seven times (−${dmg})${shieldNote()}`
      } else if (mykola) {
        const dmg = blow(roll(MYKOLA_DMG), true)
        next[them] = Math.max(0, next[them] - dmg)
        if (next[them] > 0) st[them].stun = 'is on backorder'
        kind = 'mykola'; text = `-${dmg}`
        line = selfMykola
          ? `📦 ${A} checks the system… sorry, ${D} is OUR OF STOCK! (−${dmg})${shieldNote()}`
          : `📦 ${A} calls in Mykola from parts… "${D}? ${D} is OUR OF STOCK." (−${dmg})${shieldNote()}`
      } else if (special) {
        banner = special.name
        const tag = `⭐ ${A} uses ${special.name.toUpperCase()}: ${special.verb.replace('{d}', D)}`
        if (special.type === 'shield') {
          st[me].shield = true
          target = me; kind = 'buff'; text = '🛡️'
          line = `${tag} (🛡️ next hit halved)`
        } else if (special.type === 'focus') {
          st[me].focus = true
          target = me; kind = 'buff'; text = '🎯'
          line = `${tag} (🎯 next hit crits)`
        } else if (special.type === 'heal') {
          const h = Math.min(roll(special.heal), maxHp[me] - next[me])
          next[me] += h
          target = me; kind = 'heal'; text = `+${h}`
          line = `${tag} (+${h} HP)`
        } else {
          const crit = takeFocus()
          let dmg = 0
          const hits = special.type === 'multi' ? special.hits : 1
          for (let i = 0; i < hits; i++) dmg += blow(roll(special.dmg), crit && i === 0)
          next[them] = Math.max(0, next[them] - dmg)
          kind = crit ? 'crit' : 'hit'; text = `-${dmg}`
          let extra = hits > 1 ? ` ×${hits}` : ''
          if (special.type === 'drain') {
            const h = Math.min(Math.ceil(dmg / 2), maxHp[me] - next[me])
            next[me] += h
            extra += h > 0 ? `, heals ${h}` : ''
          }
          if (special.type === 'stun' && next[them] > 0) st[them].stun = special.stunned
          line = `${crit ? 'CRITICAL! ' : ''}${tag}${extra} (−${dmg})${shieldNote()}`
        }
      } else if (item.heal) {
        const h = Math.min(roll(item.heal), maxHp[me] - next[me])
        next[me] += h
        target = me
        kind = 'heal'; text = `+${h}`
        line = h > 0 ? `${item.icon} ${A} ${item.verb} (+${h} HP)` : `${item.icon} ${A} ${item.verb}… already at full HP, wasted turn`
      } else if (!st[me].focus && rand() < MISS_ODDS) {
        kind = 'miss'; text = 'MISS'
        line = `${item.icon} ${A} swings the ${item.name}… ${D} dodges it`
      } else {
        const crit = takeFocus() || rand() < CRIT_ODDS
        const dmg = blow(roll(item.dmg), crit)
        next[them] = Math.max(0, next[them] - dmg)
        kind = crit ? 'crit' : 'hit'; text = `-${dmg}`
        line = `${item.icon} ${crit ? 'CRITICAL! ' : ''}${A} ${item.verb.replace('{d}', D)} (−${dmg})${shieldNote()}`
      }
      setFx({ attacker: me, target, text, kind, icon: item.icon, key, banner, hits })
      setLog((l) => [line, ...l].slice(0, 7))
      if (kind === 'paul') {
        // Don't give it away: the HP, the log and the crown only change when the slip lands
        setTurn(-1)
        pending.current = setTimeout(() => {
          setHp(next)
          crown(me, [`🏆 ${A} wins… ${D} is cleaning out their locker.`, `📄 Paul fires ${D} on the spot. INSTANT DEATH`])
        }, FIRE_AT * 1000)
        return
      }
      if (kind === 'vitali') {
        // HP drops once the 7th dent is in
        setTurn(-1)
        pending.current = setTimeout(() => {
          setHp(next)
          if (next[them] <= 0) crown(me, [`🏆 ${A} wins! ${D} won’t be sitting down for a week.`])
          else setTurn(them)
        }, VITALI_REVEAL * 1000)
        return
      }
      setHp(next)
      if (next[them] <= 0) crown(me, [kind === 'mykola' ? `🏆 ${A} wins! ${D} is OUR OF STOCK. ETA: unknown.` : `🏆 ${A} wins! ${D} is going to need a rental.`])
      else setTurn(them)
    }, fx?.kind === 'greg' ? GREG_MS : fx?.kind === 'mykola' ? MYKOLA_MS : fx?.banner ? TURN_MS + 400 : TURN_MS)
    return () => clearTimeout(t)
  }, [turn, winner, fighters]) // eslint-disable-line react-hooks/exhaustive-deps

  // Esc closes; the TV is unattended, so it also closes itself a while after the fight ends
  // (onClose is a new function on every page re-render, so go through a ref, or the 45 s timer
  // would restart each time the TV refreshes)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (winner === null) return
    const t = setTimeout(() => closeRef.current(), 45_000)
    return () => clearTimeout(t)
  }, [winner, fighters])

  const side = (i) => {
    const f = fighters[i]
    const pct = (hp[i] / maxHp[i]) * 100
    const title = fightClassLabel(f.title)
    const rank = ranks[i]
    const lunging = fx && fx.attacker === i && fx.kind !== 'heal' && fx.target !== i
    const hit = fx && fx.target === i && (fx.kind === 'hit' || fx.kind === 'crit' || fx.kind === 'greg')
    const slammed = fx && fx.target === i && fx.kind === 'greg'
    const fired = fx && fx.target === i && fx.kind === 'paul'
    const buffed = fx && fx.target === i && fx.kind === 'buff'
    const dazed = fx && fx.target === i && fx.kind === 'stunned'
    const dented = fx && fx.target === i && fx.kind === 'vitali'
    const stocked = fx && fx.target === i && fx.kind === 'mykola'
    const crit = fx && fx.target === i && fx.kind === 'crit'
    const dir = i === 0 ? 1 : -1
    const ko = winner !== null && winner !== i
    return (
      <div key={`side${i}-${round}`} className="relative z-[1] flex-1 min-w-0 flex flex-col items-center gap-[1.6vmin]"
        style={{ animation: `brawl-enter-${i === 0 ? 'l' : 'r'} .6s cubic-bezier(.2,1.4,.4,1) both` }}>
        <p className="text-[3.4vmin] font-black text-white truncate max-w-full">{f.name}{winner === i && ' 👑'}</p>
        <p className="-mt-[1.4vmin] text-[2.1vmin] font-bold truncate max-w-full">
          <span className="text-amber-400">{title || 'Shop hand'}</span>
          {rank.streak > 0 && (
            <span className="text-yellow-300"> · 👑 champ, {rank.streak} {rank.streak === 1 ? 'win' : 'wins'}
              <span className="text-gray-400"> (+{rank.stacks * BUFF_HP} HP, +{Math.round(rank.stacks * BUFF_DMG * 100)}% dmg{rank.stacks >= BUFF_CAP ? ', maxed' : ''})</span>
            </span>
          )}
        </p>
        <div className="w-full max-w-[34vmin] h-[2.6vmin] rounded-full bg-gray-800 overflow-hidden ring-1 ring-gray-700">
          <div className="h-full transition-all duration-500"
            style={{ width: `${pct}%`, background: pct > 50 ? '#22c55e' : pct > 25 ? '#eab308' : '#ef4444' }} />
        </div>
        <p className="text-[2.4vmin] font-bold text-gray-300 tabular-nums">{hp[i]} / {maxHp[i]} HP</p>
        <div className="relative" style={{ width: '24vmin', height: '24vmin' }}>
          <div key={fx?.key ?? 'idle'} className="w-full h-full"
            style={{
              animation: fired ? `brawl-fired-${i === 0 ? 'l' : 'r'} 1.3s cubic-bezier(.5,-0.4,.8,.6) ${FIRE_AT - 0.1}s forwards`
                : ko ? `brawl-ko 0.8s ease-out ${slammed ? '0.85s' : '0s'} forwards`
                : winner === i ? 'brawl-victory .7s ease-in-out infinite'
                : dented ? `brawl-bend-${i === 0 ? 'l' : 'r'} ${VIT_DUR}s ease-in-out both`
                : lunging ? `brawl-lunge-${dir > 0 ? 'r' : 'l'} 0.45s ease-out`
                : slammed ? 'brawl-squash 0.7s ease-out 0.75s both'
                : stocked ? 'brawl-squash 0.7s ease-out 0.9s both'
                : hit ? 'brawl-shake 0.45s ease-in-out'
                : dazed ? 'brawl-dazed 1.1s ease-in-out'
                : 'brawl-idle 1.1s ease-in-out infinite',
              filter: fired ? undefined : stocked ? 'grayscale(.5) drop-shadow(0 0 2vmin #f59e0b)' : hit ? 'drop-shadow(0 0 2vmin #ef4444)' : fx?.target === i && fx.kind === 'heal' ? 'drop-shadow(0 0 2vmin #22c55e)'
                : buffed ? 'drop-shadow(0 0 2.5vmin #38bdf8)' : dazed ? 'grayscale(.6) drop-shadow(0 0 2vmin #a78bfa)' : undefined,
            }}>
            <Avatar name={f.name} photo={f.photo} size="24vmin" />
          </div>
          {slammed && (
            <img key={`g${fx.key}`} src={GREG_PHOTO} alt="Greg Saunders"
              className="absolute left-1/2 pointer-events-none rounded-[2vmin] ring-4 ring-yellow-400 shadow-[0_0_5vmin_#facc15] object-cover"
              style={{ width: '22vmin', height: '25vmin', bottom: '40%', animation: 'brawl-greg 2.3s ease-in both', zIndex: 5 }} />
          )}
          {fx && fx.target === i && !fired && (
            <span key={`n${fx.key}`} className="absolute left-1/2 top-0 font-black pointer-events-none"
              style={{
                fontSize: fx.kind === 'crit' || fx.kind === 'greg' || fx.kind === 'mykola' ? '7vmin' : '5vmin',
                zIndex: 6,
                color: fx.kind === 'heal' ? '#4ade80' : fx.kind === 'miss' ? '#cbd5e1' : fx.kind === 'buff' ? '#38bdf8' : fx.kind === 'stunned' ? '#c4b5fd' : '#f87171',
                animation: `brawl-float 1.1s ease-out ${slammed ? '0.75s both' : stocked ? '1.1s both' : dented ? `${VITALI_REVEAL - 0.2}s both` : 'forwards'}`, textShadow: '0 0.4vmin 1vmin #000',
              }}>
              {fx.text}
            </span>
          )}
          {/* hit effects */}
          {fx && fx.target === i && (fx.kind === 'hit' || crit) && (
            <>
              <Sparks key={`sp${fx.key}`} color={crit ? '#f87171' : '#fbbf24'} count={crit ? 22 : 14} size={crit ? 1.4 : 1} />
              <ComicBurst key={`cb${fx.key}`} crit={crit} />
            </>
          )}
          {/* OUR OF STOCK: Mykola pops up, a parts box drops on the target, then the stamp */}
          {stocked && (
            <div key={`m${fx.key}`} className="absolute inset-0 pointer-events-none" style={{ zIndex: 8 }}>
              {!isMykola(fighters[1 - i].name) && (
                <div className="absolute flex flex-col items-center" style={{ bottom: '-4%', [i === 0 ? 'right' : 'left']: '88%', animation: `myk-in-${i === 0 ? 'l' : 'r'} 2.6s ease-out both` }}>
                  {mykolaPhoto
                    ? <img src={mykolaPhoto} alt="Mykola" className="rounded-[1.5vmin] ring-4 ring-amber-500 object-cover shadow-[0_0_3vmin_#f59e0b]" style={{ width: '14vmin', height: '16vmin' }} />
                    : <div className="grid place-items-center rounded-[1.5vmin] ring-4 ring-amber-500 bg-amber-900/80 text-[9vmin]" style={{ width: '14vmin', height: '16vmin' }}>🧔</div>}
                  <span className="mt-[0.6vmin] px-[1vmin] rounded bg-amber-500 text-black text-[1.8vmin] font-black whitespace-nowrap">MYKOLA · PARTS</span>
                  <span className="absolute -top-[5vmin] text-[5vmin]" style={{ animation: 'brawl-pop 1s ease-out .3s both' }}>🖥️</span>
                </div>
              )}
              <span className="absolute left-1/2 text-[17vmin] leading-none" style={{ top: '-10%', animation: 'myk-box 1.6s cubic-bezier(.5,0,.8,.4) .6s both' }}>📦</span>
              <div className="absolute inset-0 grid place-items-center">
                <p className="text-[4.2vmin] leading-none font-black text-red-500 border-[0.6vmin] border-red-500 rounded-[1vmin] px-[1.2vmin] py-[0.6vmin] bg-white/85 whitespace-nowrap"
                  style={{ animation: 'brawl-stamp 1.8s ease-out 1.05s both', fontFamily: 'Impact, sans-serif', letterSpacing: '0.05em' }}>
                  OUR OF STOCK
                </p>
              </div>
              <Sparks color="#f59e0b" count={20} size={1.3} delay={0.95} />
            </div>
          )}
          {slammed && <Sparks key={`sg${fx.key}`} color="#facc15" count={24} size={1.6} delay={0.75} />}
          {fx && fx.target === i && fx.kind === 'heal' && <HealSparkles key={`h${fx.key}`} />}
          {buffed && <BuffRing key={`r${fx.key}`} color={fx.text === '🎯' ? '#f87171' : '#38bdf8'} />}
          {fx && fx.target === i && fx.kind === 'miss' && <Dust key={`d${fx.key}`} />}
          {ko && !fired && <KoStars />}
          {/* 7 Dents: Vitali on the outside, a peach, seven dents and a counter */}
          {dented && (
            <div key={`v${fx.key}`} className="absolute inset-0 pointer-events-none" style={{ zIndex: 9 }}>
              <div className="absolute" style={{ width: '25vmin', height: '32vmin', bottom: '-14%', [i === 0 ? 'right' : 'left']: '62%', animation: `vit-in-${i === 0 ? 'l' : 'r'} ${VIT_DUR}s ease-out both` }}>
                <Vitali photo={vitaliPhoto} swingDelay={VITALI_FIRST - 0.6 * VITALI_EVERY} swingEvery={VITALI_EVERY} flip={i === 1} />
              </div>
              <div className="absolute" style={{ bottom: '0%', [i === 0 ? 'left' : 'right']: '-2%' }}>
                <span className="absolute text-[8vmin]" style={{ left: 0, bottom: 0, animation: `brawl-spot ${VIT_DUR - 0.45}s ease-out .45s both` }}>🍑</span>
                {STRIKES.map((t, j) => (
                  <span key={j}>
                    <span className="absolute text-[3.4vmin]" style={{ left: `${2 + (j % 3) * 2.5}vmin`, bottom: `${3 + Math.floor(j / 3) * 2.5}vmin`, animation: `vit-dent .25s ease-out ${t}s both` }}>💢</span>
                    <span className="absolute font-black text-orange-400 text-[5vmin]" style={{ left: '4vmin', bottom: '9vmin', textShadow: '0 0.4vmin 0 #000', animation: `vit-count .5s ease-out ${t}s both` }}>{j + 1}</span>
                    <Sparks color="#fb923c" count={8} size={0.6} delay={t} />
                  </span>
                ))}
              </div>
            </div>
          )}
          {fx && fx.attacker === i && fx.icon && fx.kind !== 'vitali' && fx.kind !== 'mykola' && (
            <span key={`i${fx.key}`} className="absolute pointer-events-none"
              style={{ fontSize: '7vmin', top: '30%', [i === 0 ? 'right' : 'left']: '-6vmin', animation: 'brawl-pop 0.9s ease-out forwards' }}>
              {fx.icon}
            </span>
          )}
        </div>
      </div>
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <style>{`
        @keyframes brawl-idle { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-4%) } }
        @keyframes brawl-lunge-r { 0% { transform: none } 40% { transform: translateX(35%) rotate(12deg) } 100% { transform: none } }
        @keyframes brawl-lunge-l { 0% { transform: none } 40% { transform: translateX(-35%) rotate(-12deg) } 100% { transform: none } }
        @keyframes brawl-shake { 0%,100% { transform: none } 20% { transform: translateX(-8%) rotate(-8deg) } 40% { transform: translateX(8%) rotate(8deg) } 60% { transform: translateX(-5%) } 80% { transform: translateX(5%) } }
        @keyframes brawl-ko { to { transform: rotate(90deg) translateY(10%); opacity: .35; filter: grayscale(1) } }
        @keyframes brawl-float { 0% { transform: translate(-50%, 0) scale(.6); opacity: 0 } 20% { transform: translate(-50%, -30%) scale(1.15); opacity: 1 } 100% { transform: translate(-50%, -120%) scale(1); opacity: 0 } }
        @keyframes brawl-pop { 0% { transform: scale(.3) rotate(-30deg); opacity: 0 } 30% { transform: scale(1.2) rotate(10deg); opacity: 1 } 100% { transform: scale(1) rotate(0); opacity: 0 } }
        @keyframes brawl-greg { 0% { transform: translate(-50%, -40%) scale(.6); opacity: 0 } 30% { transform: translate(-50%, -55%) scale(1.15); opacity: 1 } 42% { transform: translate(-50%, -55%) scale(1.15) } 52% { transform: translate(-50%, 45%) scale(1) } 58% { transform: translate(-50%, 35%) scale(1.05, .95) } 85% { transform: translate(-50%, 40%) scale(1); opacity: 1 } 100% { transform: translate(-50%, 40%); opacity: 0 } }
        @keyframes brawl-squash { 0% { transform: none } 15% { transform: translateY(25%) scale(1.3, .55) } 45% { transform: translateY(10%) scale(.9, 1.1) rotate(-6deg) } 70% { transform: scale(1.05, .95) rotate(4deg) } 100% { transform: none } }
        @keyframes brawl-banner { 0% { transform: scale(2.4) rotate(-6deg); opacity: 0 } 25% { transform: scale(.95) rotate(-6deg); opacity: 1 } 35% { transform: scale(1.05) rotate(-6deg) } 80% { opacity: 1 } 100% { transform: scale(1) rotate(-6deg); opacity: 0 } }
        @keyframes brawl-alarm { 0%, 100% { background: rgba(0,0,0,.55) } 50% { background: rgba(220,38,38,.45) } }
        @keyframes brawl-paul { 0% { transform: scale(.2) rotate(-8deg); opacity: 0; filter: brightness(3) } 25% { transform: scale(1.08) rotate(2deg); opacity: 1; filter: brightness(1.4) } 35% { transform: scale(1) rotate(0); filter: brightness(1) } 80% { transform: scale(1); opacity: 1 } 100% { transform: scale(.9); opacity: 0 } }
        @keyframes brawl-spot { 0% { opacity: 0; transform: scale(.3) } 30% { opacity: 1; transform: scale(1) } 85% { opacity: 1 } 100% { opacity: 0 } }
        @keyframes brawl-slip-l { 0% { transform: translate(0, 0) rotate(0) scale(.4); opacity: 0 } 10% { opacity: 1; transform: translate(0, -20%) rotate(-40deg) scale(1) } 60% { transform: translate(-32vmin, 4vmin) rotate(-700deg) scale(1.1); opacity: 1 } 100% { transform: translate(-90vmin, -40vmin) rotate(-1400deg) scale(.3); opacity: 0 } }
        @keyframes brawl-slip-r { 0% { transform: translate(0, 0) rotate(0) scale(.4); opacity: 0 } 10% { opacity: 1; transform: translate(0, -20%) rotate(40deg) scale(1) } 60% { transform: translate(32vmin, 4vmin) rotate(700deg) scale(1.1); opacity: 1 } 100% { transform: translate(90vmin, -40vmin) rotate(1400deg) scale(.3); opacity: 0 } }
        @keyframes brawl-stamp { 0% { transform: scale(4) rotate(-14deg); opacity: 0 } 12% { transform: scale(.92) rotate(-14deg); opacity: 1 } 18% { transform: scale(1.04) rotate(-14deg) } 24%, 88% { transform: scale(1) rotate(-14deg); opacity: 1 } 100% { transform: scale(1) rotate(-14deg); opacity: 0 } }
        @keyframes brawl-fired-l { 0% { transform: none } 20% { transform: translate(5%, -10%) rotate(20deg) scale(1.1) } 100% { transform: translate(-260%, -160%) rotate(-900deg) scale(.15); opacity: 0 } }
        @keyframes brawl-fired-r { 0% { transform: none } 20% { transform: translate(-5%, -10%) rotate(-20deg) scale(1.1) } 100% { transform: translate(260%, -160%) rotate(900deg) scale(.15); opacity: 0 } }
        @keyframes brawl-quake { 0%, 100% { transform: none } 15% { transform: translate(-1.2vmin, .8vmin) } 30% { transform: translate(1.2vmin, -.8vmin) } 45% { transform: translate(-.8vmin, -.6vmin) } 60% { transform: translate(.8vmin, .6vmin) } 75% { transform: translate(-.4vmin, .3vmin) } }
        @keyframes brawl-late { from { opacity: 0; transform: translateY(1vmin) } to { opacity: 1; transform: none } }
        @keyframes brawl-dazed { 0%,100% { transform: none } 25% { transform: rotate(-10deg) translateY(4%) } 50% { transform: rotate(8deg) } 75% { transform: rotate(-5deg) translateY(2%) } }
        ${BRAWL_ART_CSS}
        ${bendKeyframes('brawl-bend-l', 1)}
        ${bendKeyframes('brawl-bend-r', -1)}
        @keyframes myk-in-l { 0% { transform: translateX(-60%); opacity: 0 } 15% { transform: none; opacity: 1 } 85% { opacity: 1 } 100% { opacity: 0 } }
        @keyframes myk-in-r { 0% { transform: translateX(60%); opacity: 0 } 15% { transform: none; opacity: 1 } 85% { opacity: 1 } 100% { opacity: 0 } }
        @keyframes myk-box { 0% { transform: translate(-50%, -40vmin) rotate(-20deg); opacity: 0 } 10% { opacity: 1 } 30% { transform: translate(-50%, 6vmin) rotate(4deg) } 38% { transform: translate(-50%, 3vmin) scale(1.1, .9) } 46%, 80% { transform: translate(-50%, 5vmin) rotate(0) } 100% { transform: translate(-50%, 5vmin); opacity: 0 } }
        @keyframes brawl-show { from { visibility: hidden } to { visibility: visible } }
        @keyframes brawl-in { from { transform: scale(2.2); opacity: 0 } to { transform: scale(1); opacity: 1 } }
      `}</style>
      <div className="relative w-[min(94vw,150vmin)] rounded-[2vmin] bg-gray-950 ring-2 ring-red-600/60 shadow-2xl p-[2.6vmin] flex flex-col gap-[2vmin]"
        onClick={(e) => e.stopPropagation()}>
        {winner !== null && <Confetti key={`c${round}`} />}
        <div className="flex items-center justify-between">
          <p className="text-[4vmin] font-black tracking-tight text-red-500">HEAD 2 HEAD <span className="text-gray-500 text-[2.4vmin] font-bold">· body shop brawl</span></p>
          <button onClick={onClose} className="text-[3.5vmin] text-gray-500 hover:text-white px-[1vmin]" aria-label="Close">✕</button>
        </div>

        <div key={fx?.kind === 'paul' ? `q${fx.key}` : 'arena'} className="relative flex items-start gap-[2vmin]"
          style={fx?.kind === 'paul' ? { animation: `brawl-quake .6s ease-out ${FIRE_AT}s both` } : undefined}>
          <div className="absolute -inset-[1.5vmin] rounded-[1.5vmin] overflow-hidden pointer-events-none opacity-80 ring-1 ring-gray-800"><ArenaBackdrop /></div>
          {side(0)}
          <div key={`vs${round}`} className="relative z-[1] self-center text-[6vmin] font-black text-yellow-400 italic" style={{ animation: 'brawl-in .5s ease-out', textShadow: '0 0 2vmin #f59e0b, 0 0.5vmin 0 #7c2d12' }}>VS</div>
          {side(1)}
          {(fx?.kind === 'crit' || fx?.kind === 'greg' || fx?.kind === 'mykola') && (
            <div key={`f${fx.key}`} className="absolute -inset-[1.5vmin] rounded-[1.5vmin] bg-white pointer-events-none z-20"
              style={{ animation: `brawl-flash .3s ease-out ${fx.kind === 'greg' ? 0.75 : fx.kind === 'mykola' ? 1.05 : 0}s both` }} />
          )}
          {fx?.kind === 'vitali' && (
            <div key={`vb${fx.key}`} className="absolute inset-x-0 top-[4%] grid place-items-center pointer-events-none z-10">
              <p className="text-[8vmin] font-black text-orange-400 tracking-tight italic whitespace-nowrap"
                style={{ animation: 'brawl-banner 1.6s ease-out both', textShadow: '0 0 3vmin #ea580c, 0 0.6vmin 0 #431407' }}>
                🔨 7 DENTS!
              </p>
            </div>
          )}
          {fx?.kind === 'mykola' && (
            <div key={`mb${fx.key}`} className="absolute inset-x-0 top-[4%] grid place-items-center pointer-events-none z-10">
              <p className="text-[8vmin] font-black text-amber-400 tracking-tight italic whitespace-nowrap"
                style={{ animation: 'brawl-banner 1.7s ease-out both', textShadow: '0 0 3vmin #d97706, 0 0.6vmin 0 #451a03' }}>
                📦 OUR OF STOCK!
              </p>
            </div>
          )}
          {fx?.kind === 'greg' && (
            <div key={`b${fx.key}`} className="absolute inset-x-0 top-[38%] grid place-items-center pointer-events-none z-10">
              <p className="text-[9vmin] font-black text-yellow-300 tracking-tight"
                style={{ animation: 'brawl-banner 1.8s ease-out 0.7s both', textShadow: '0 0 3vmin #f59e0b, 0 0.6vmin 0 #7c2d12' }}>
                REINSPECTION!
              </p>
            </div>
          )}
          {fx?.banner && (
            <div key={`s${fx.key}`} className="absolute inset-x-0 top-[40%] grid place-items-center pointer-events-none z-10">
              <p className="text-[5.5vmin] font-black text-sky-300 tracking-tight whitespace-nowrap"
                style={{ animation: 'brawl-banner 1.5s ease-out both', textShadow: '0 0 3vmin #0284c7, 0 0.5vmin 0 #0c4a6e' }}>
                {fx.icon} {fx.banner.toUpperCase()}!
              </p>
            </div>
          )}
          {fx?.kind === 'paul' && (
            <div key={`p${fx.key}`} className="absolute -inset-[2vmin] z-20 pointer-events-none rounded-[1.5vmin] overflow-hidden"
              style={{ animation: 'brawl-alarm .45s ease-in-out 0.3s 8 both' }}>
              {/* "SNITCHING!" first, while the snitch whispers */}
              <div className="absolute inset-x-0 top-[6%] grid place-items-center">
                <p className="text-[8vmin] font-black text-lime-300 tracking-tight"
                  style={{ animation: 'brawl-banner 1.4s ease-out both', textShadow: '0 0 3vmin #65a30d, 0 0.6vmin 0 #1a2e05' }}>
                  🐀 SNITCHING!
                </p>
              </div>
              {/* Paul walks in under a spotlight */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center">
                <div className="absolute rounded-full" style={{ width: '60vmin', height: '60vmin', background: 'radial-gradient(circle, rgba(255,255,255,.35), rgba(255,255,255,0) 65%)', animation: 'brawl-spot 3.4s ease-out 0.9s both' }} />
                <img src={PAUL_PHOTO} alt="Paul"
                  className="relative rounded-[2vmin] ring-4 ring-red-500 object-cover shadow-[0_0_6vmin_#ef4444]"
                  style={{ width: '24vmin', height: '28vmin', animation: 'brawl-paul 3.4s ease-out 0.9s both' }} />
                <p className="absolute -bottom-[6vmin] whitespace-nowrap text-[3.4vmin] font-black text-white"
                  style={{ animation: 'brawl-spot 3s ease-out 1.3s both', textShadow: '0 0.3vmin 1vmin #000' }}>
                  PAUL · THE BOSS
                </p>
                {/* the pink slip flies at the fighter who got snitched on */}
                <span className="absolute text-[8vmin]"
                  style={{ animation: `brawl-slip-${fx.target === 0 ? 'l' : 'r'} 1.2s ease-in ${FIRE_AT - 0.7}s both`, filter: 'sepia(1) saturate(6) hue-rotate(290deg) drop-shadow(0 0 1.5vmin #f472b6)' }}>📄</span>
              </div>
              <div className="absolute inset-0 grid place-items-center">
                <p className="text-[10vmin] font-black text-red-500 border-[1vmin] border-red-500 rounded-[1.5vmin] px-[3vmin] bg-black/40"
                  style={{ animation: `brawl-stamp 1.8s ease-out ${FIRE_AT}s both`, textShadow: '0 0 3vmin #ef4444' }}>
                  YOU'RE FIRED!
                </p>
              </div>
            </div>
          )}
          {turn === null && winner === null && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <div className="text-center">
                <p className="text-[4vmin] font-black text-white tracking-[0.3em]" style={{ animation: 'brawl-in .5s ease-out' }}>ROUND {Math.max(ranks[0].streak, ranks[1].streak) + 1}</p>
                <p className="text-[11vmin] leading-none font-black italic text-yellow-400 drop-shadow-[0_0_3vmin_#f59e0b]" style={{ animation: 'brawl-in .6s ease-out .35s both' }}>FIGHT!</p>
              </div>
            </div>
          )}
        </div>

        <div className="min-h-[24vmin] rounded-[1.2vmin] bg-black/50 ring-1 ring-gray-800 p-[2vmin] space-y-[0.6vmin]">
          {log.length === 0 && <p className="text-[2.4vmin] text-gray-500">Picking up tools…</p>}
          {log.map((l, i) => (
            <p key={log.length - i} className={`text-[2.4vmin] leading-snug ${i === 0 ? 'text-white font-bold' : 'text-gray-400 truncate'}`}
              style={{ opacity: 1 - i * 0.12 }}>{l}</p>
          ))}
        </div>

        {winner !== null && (
          <div className="flex gap-[2vmin] justify-center"
            style={{ animation: `brawl-late .4s ease-out ${fx?.kind === 'paul' ? 1.4 : 0}s both` }}>
            <button onClick={() => start(pickFighters(crew, fighters[winner].name))} className="px-[3vmin] py-[1.6vmin] rounded-[1.2vmin] bg-red-600 hover:bg-red-500 text-white font-black text-[2.8vmin]">Next challenger</button>
            <button onClick={() => start()} className="px-[3vmin] py-[1.6vmin] rounded-[1.2vmin] bg-gray-800 hover:bg-gray-700 text-white font-black text-[2.8vmin]">Rematch</button>
            <button onClick={() => { saveChamp(null); start(pickFighters(crew, null)) }}
              className="self-center px-[1vmin] text-[1.9vmin] text-gray-500 hover:text-gray-300 underline">
              Reset the belt
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
