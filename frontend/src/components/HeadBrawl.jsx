import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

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

// Truly random float in [0, 1)
function rand() {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] / 2 ** 32
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const roll = ([lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1))
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '?'

function pickFighters(crew) {
  const pool = [...crew]
  if (pool.length < 2) pool.push({ name: 'The Frame Machine', photo: null })
  const a = pool.splice(Math.floor(rand() * pool.length), 1)[0]
  const b = pool[Math.floor(rand() * pool.length)]
  return [a, b]
}

export default function HeadBrawl({ crew, onClose, Avatar }) {
  const [fighters, setFighters] = useState(() => pickFighters(crew))
  const [hp, setHp] = useState([HP, HP])
  const [turn, setTurn] = useState(null) // whose go it is (0 / 1); null = intro
  const [log, setLog] = useState([])
  const [fx, setFx] = useState(null) // { attacker, target, text, kind, key }
  const [winner, setWinner] = useState(null)
  const hpRef = useRef(hp)
  hpRef.current = hp
  const pending = useRef(null) // the delayed "you're fired" reveal, cancelled on rematch / close
  useEffect(() => () => clearTimeout(pending.current), [])

  const start = useCallback((newFighters) => {
    clearTimeout(pending.current)
    if (newFighters) setFighters(newFighters)
    setHp([HP, HP]); setLog([]); setFx(null); setWinner(null); setTurn(null)
    const t = setTimeout(() => setTurn(rand() < 0.5 ? 0 : 1), 1500)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => start(), [start])

  // One move per tick
  useEffect(() => {
    if (turn === null || turn < 0 || winner !== null) return
    const t = setTimeout(() => {
      const me = turn, them = 1 - turn
      const A = first(fighters[me].name), D = first(fighters[them].name)
      const paul = rand() < PAUL_ODDS
      const greg = !paul && rand() < GREG_ODDS
      const item = paul ? { icon: '🐀' } : greg ? { icon: '📋' } : pick(ITEMS)
      const next = [...hpRef.current]
      let line, kind, text, target = them
      if (paul) {
        next[them] = 0
        kind = 'paul'; text = 'FIRED'
        line = `🐀 ${A} snitches to Paul…`
      } else if (greg) {
        const dmg = roll(GREG_DMG) * 2
        next[them] = Math.max(0, next[them] - dmg)
        kind = 'greg'; text = `-${dmg}`
        line = `📋 ${A} calls in Greg Saunders… REINSPECTION! CRITICAL on ${D} (−${dmg})`
      } else if (item.heal) {
        const h = Math.min(roll(item.heal), HP - next[me])
        next[me] += h
        target = me
        kind = 'heal'; text = `+${h}`
        line = h > 0 ? `${item.icon} ${A} ${item.verb} (+${h} HP)` : `${item.icon} ${A} ${item.verb}… already at full HP, wasted turn`
      } else if (rand() < MISS_ODDS) {
        kind = 'miss'; text = 'MISS'
        line = `${item.icon} ${A} swings the ${item.name}… ${D} dodges it`
      } else {
        const crit = rand() < CRIT_ODDS
        const dmg = roll(item.dmg) * (crit ? 2 : 1)
        next[them] = Math.max(0, next[them] - dmg)
        kind = crit ? 'crit' : 'hit'; text = `-${dmg}`
        line = `${item.icon} ${crit ? 'CRITICAL! ' : ''}${A} ${item.verb.replace('{d}', D)} (−${dmg})`
      }
      setFx({ attacker: me, target, text, kind, icon: item.icon, key: Math.random() })
      setLog((l) => [line, ...l].slice(0, 7))
      if (kind === 'paul') {
        // Don't give it away: the HP, the log and the crown only change when the slip lands
        setTurn(-1)
        pending.current = setTimeout(() => {
          setHp(next)
          setWinner(me)
          setLog((l) => [
            `🏆 ${first(fighters[me].name)} wins… ${D} is cleaning out their locker.`,
            `📄 Paul fires ${D} on the spot. INSTANT DEATH`, ...l].slice(0, 7))
        }, FIRE_AT * 1000)
        return
      }
      setHp(next)
      if (next[them] <= 0) {
        setWinner(me)
        setLog((l) => [`🏆 ${first(fighters[me].name)} wins! ${D} is going to need a rental.`, ...l].slice(0, 7))
      } else setTurn(them)
    }, fx?.kind === 'greg' ? GREG_MS : TURN_MS)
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
    const pct = (hp[i] / HP) * 100
    const lunging = fx && fx.attacker === i && fx.kind !== 'heal' && fx.target !== i
    const hit = fx && fx.target === i && (fx.kind === 'hit' || fx.kind === 'crit' || fx.kind === 'greg')
    const slammed = fx && fx.target === i && fx.kind === 'greg'
    const fired = fx && fx.target === i && fx.kind === 'paul'
    const dir = i === 0 ? 1 : -1
    const ko = winner !== null && winner !== i
    return (
      <div className="flex-1 min-w-0 flex flex-col items-center gap-[1.6vmin]">
        <p className="text-[3.4vmin] font-black text-white truncate max-w-full">{f.name}{winner === i && ' 👑'}</p>
        <div className="w-full max-w-[34vmin] h-[2.6vmin] rounded-full bg-gray-800 overflow-hidden ring-1 ring-gray-700">
          <div className="h-full transition-all duration-500"
            style={{ width: `${pct}%`, background: pct > 50 ? '#22c55e' : pct > 25 ? '#eab308' : '#ef4444' }} />
        </div>
        <p className="text-[2.4vmin] font-bold text-gray-300 tabular-nums">{hp[i]} / {HP} HP</p>
        <div className="relative" style={{ width: '24vmin', height: '24vmin' }}>
          <div key={fx?.key ?? 'idle'} className="w-full h-full"
            style={{
              animation: fired ? `brawl-fired-${i === 0 ? 'l' : 'r'} 1.3s cubic-bezier(.5,-0.4,.8,.6) ${FIRE_AT - 0.1}s forwards`
                : ko ? `brawl-ko 0.8s ease-out ${slammed ? '0.85s' : '0s'} forwards`
                : lunging ? `brawl-lunge-${dir > 0 ? 'r' : 'l'} 0.45s ease-out`
                : slammed ? 'brawl-squash 0.7s ease-out 0.75s both'
                : hit ? 'brawl-shake 0.45s ease-in-out'
                : 'brawl-idle 1.1s ease-in-out infinite',
              filter: fired ? undefined : hit ? 'drop-shadow(0 0 2vmin #ef4444)' : fx?.target === i && fx.kind === 'heal' ? 'drop-shadow(0 0 2vmin #22c55e)' : undefined,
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
                fontSize: fx.kind === 'crit' || fx.kind === 'greg' ? '7vmin' : '5vmin',
                zIndex: 6,
                color: fx.kind === 'heal' ? '#4ade80' : fx.kind === 'miss' ? '#cbd5e1' : '#f87171',
                animation: `brawl-float 1.1s ease-out ${slammed ? '0.75s both' : 'forwards'}`, textShadow: '0 0.4vmin 1vmin #000',
              }}>
              {fx.text}
            </span>
          )}
          {fx && fx.attacker === i && (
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
        @keyframes brawl-in { from { transform: scale(2.2); opacity: 0 } to { transform: scale(1); opacity: 1 } }
      `}</style>
      <div className="w-[min(94vw,150vmin)] rounded-[2vmin] bg-gray-950 ring-2 ring-red-600/60 shadow-2xl p-[3vmin] flex flex-col gap-[2.5vmin]"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-[4vmin] font-black tracking-tight text-red-500">HEAD 2 HEAD <span className="text-gray-500 text-[2.4vmin] font-bold">· body shop brawl</span></p>
          <button onClick={onClose} className="text-[3.5vmin] text-gray-500 hover:text-white px-[1vmin]" aria-label="Close">✕</button>
        </div>

        <div key={fx?.kind === 'paul' ? `q${fx.key}` : 'arena'} className="relative flex items-start gap-[2vmin]"
          style={fx?.kind === 'paul' ? { animation: `brawl-quake .6s ease-out ${FIRE_AT}s both` } : undefined}>
          {side(0)}
          <div className="self-center text-[6vmin] font-black text-yellow-400" style={{ animation: 'brawl-in .5s ease-out' }}>VS</div>
          {side(1)}
          {fx?.kind === 'greg' && (
            <div key={`b${fx.key}`} className="absolute inset-x-0 top-[38%] grid place-items-center pointer-events-none z-10">
              <p className="text-[9vmin] font-black text-yellow-300 tracking-tight"
                style={{ animation: 'brawl-banner 1.8s ease-out 0.7s both', textShadow: '0 0 3vmin #f59e0b, 0 0.6vmin 0 #7c2d12' }}>
                REINSPECTION!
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
              <p className="text-[11vmin] font-black text-yellow-400 drop-shadow-[0_0_3vmin_#f59e0b]" style={{ animation: 'brawl-in .6s ease-out' }}>FIGHT!</p>
            </div>
          )}
        </div>

        <div className="min-h-[24vmin] rounded-[1.2vmin] bg-black/50 ring-1 ring-gray-800 p-[2vmin] space-y-[0.6vmin]">
          {log.length === 0 && <p className="text-[2.4vmin] text-gray-500">Picking up tools…</p>}
          {log.map((l, i) => (
            <p key={log.length - i} className={`text-[2.4vmin] leading-snug ${i === 0 ? 'text-white font-bold' : 'text-gray-400'}`}
              style={{ opacity: 1 - i * 0.12 }}>{l}</p>
          ))}
        </div>

        {winner !== null && (
          <div className="flex gap-[2vmin] justify-center"
            style={{ animation: `brawl-late .4s ease-out ${fx?.kind === 'paul' ? 1.4 : 0}s both` }}>
            <button onClick={() => start()} className="px-[3vmin] py-[1.6vmin] rounded-[1.2vmin] bg-red-600 hover:bg-red-500 text-white font-black text-[2.8vmin]">Rematch</button>
            <button onClick={() => start(pickFighters(crew))} className="px-[3vmin] py-[1.6vmin] rounded-[1.2vmin] bg-gray-800 hover:bg-gray-700 text-white font-black text-[2.8vmin]">New fighters</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
