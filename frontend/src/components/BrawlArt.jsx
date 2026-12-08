// Art + effects for the Head 2 Head easter egg (HeadBrawl.jsx). All drawn in SVG / CSS so nothing
// extra has to load on the TV. Keyframes live in BRAWL_ART_CSS, injected once by HeadBrawl.

const r = () => Math.random() // cosmetic only; the fight's odds use crypto in HeadBrawl

// The arena: back wall with a pegboard of tool outlines, hanging shop lights, a two-post lift
// and an epoxy floor. Sits behind the fighters at low contrast.
export function ArenaBackdrop() {
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="bw-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#111827" /><stop offset="1" stopColor="#1f2937" />
        </linearGradient>
        <linearGradient id="bw-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#374151" /><stop offset="1" stopColor="#0b0f17" />
        </linearGradient>
        <radialGradient id="bw-cone" cx=".5" cy="0" r="1">
          <stop offset="0" stopColor="#fde68a" stopOpacity=".28" /><stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
        <pattern id="bw-peg" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r=".7" fill="#4b5563" />
        </pattern>
      </defs>
      <rect width="400" height="200" fill="url(#bw-wall)" />
      {/* pegboard with tool outlines */}
      <rect x="14" y="70" width="70" height="58" rx="2" fill="#1e293b" />
      <rect x="14" y="70" width="70" height="58" rx="2" fill="url(#bw-peg)" />
      <g stroke="#64748b" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity=".8" transform="translate(-10 48) scale(.62)">
        <path d="M34 32 v28 M28 32 h12" /> {/* hammer */}
        <path d="M54 30 v30 M50 30 q4 -6 8 0" /> {/* wrench */}
        <path d="M74 32 l10 26 M84 32 l-10 26" /> {/* pliers */}
        <path d="M100 30 v30 M96 30 h8 v6 h-8" /> {/* screwdriver */}
        <circle cx="122" cy="44" r="9" /> {/* tape */}
      </g>
      {/* "SAFETY FIRST" sign */}
      <rect x="168" y="26" width="84" height="20" rx="2" fill="#eab308" opacity=".7" />
      <text x="210" y="40" textAnchor="middle" fontSize="10" fontWeight="900" fill="#111827" fontFamily="sans-serif">SAFETY FIRST</text>
      <text x="210" y="55" textAnchor="middle" fontSize="7" fontWeight="700" fill="#6b7280" fontFamily="sans-serif">0 DAYS WITHOUT A BRAWL</text>
      {/* two-post lift */}
      <g fill="#334155">
        <rect x="178" y="64" width="7" height="76" /><rect x="235" y="64" width="7" height="76" />
        <rect x="170" y="96" width="80" height="4" rx="1" fill="#475569" />
      </g>
      {/* hanging lights + light cones */}
      {[70, 210, 340].map((x) => (
        <g key={x}>
          <line x1={x} y1="0" x2={x} y2="10" stroke="#374151" />
          <rect x={x - 16} y="10" width="32" height="4" rx="2" fill="#fef3c7" />
          <path d={`M${x - 16} 14 L${x - 60} 200 L${x + 60} 200 L${x + 16} 14 Z`} fill="url(#bw-cone)" />
        </g>
      ))}
      {/* floor */}
      <rect y="140" width="400" height="60" fill="url(#bw-floor)" />
      <line x1="0" y1="140" x2="400" y2="140" stroke="#4b5563" />
      <path d="M0 172 H400" stroke="#eab308" strokeWidth="2" strokeDasharray="14 10" opacity=".45" />
    </svg>
  )
}

// Spark burst where a hit lands
export function Sparks({ color = '#fbbf24', count = 14, size = 1, delay = 0 }) {
  return (
    <div className="absolute left-1/2 top-1/2 pointer-events-none" aria-hidden
      style={{ zIndex: 7, animation: delay ? `brawl-show 0s linear ${delay}s both` : undefined }}>
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + r() * 0.4
        const d = (10 + r() * 12) * size
        return (
          <span key={i} className="absolute rounded-full"
            style={{
              width: `${0.7 + r() * 0.8}vmin`, height: `${0.7 + r() * 0.8}vmin`, background: i % 3 ? color : '#fff',
              boxShadow: `0 0 1.2vmin ${color}`,
              '--dx': `${Math.cos(a) * d}vmin`, '--dy': `${Math.sin(a) * d}vmin`,
              animation: `brawl-spark ${0.45 + r() * 0.3}s cubic-bezier(.1,.7,.3,1) ${delay}s both`,
            }} />
        )
      })}
    </div>
  )
}

const WORDS = ['POW!', 'BAM!', 'WHAM!', 'BONK!', 'CLANG!', 'THWACK!', 'KRUNCH!', 'DING!']
const star = (n, ro, ri) => Array.from({ length: n * 2 }, (_, i) => {
  const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2
  const rr = i % 2 ? ri : ro
  return `${50 + Math.cos(a) * rr},${50 + Math.sin(a) * rr}`
}).join(' ')
const STAR_BIG = star(12, 50, 33)

// Comic-book word on a starburst ("POW!", or "CRIT!" in red)
export function ComicBurst({ crit = false, word }) {
  const text = word || (crit ? 'CRIT!' : WORDS[Math.floor(r() * WORDS.length)])
  const rot = Math.round((r() - 0.5) * 30)
  return (
    <div className="absolute pointer-events-none grid place-items-center" aria-hidden
      style={{ zIndex: 8, left: '50%', top: '-6%', width: crit ? '20vmin' : '15vmin', height: crit ? '20vmin' : '15vmin', '--rot': `${rot}deg`, animation: 'brawl-burst .8s ease-out forwards' }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
        <polygon points={STAR_BIG} fill={crit ? '#dc2626' : '#facc15'} stroke="#111" strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <span className="relative font-black italic" style={{ fontSize: crit ? '4.2vmin' : '3.2vmin', color: crit ? '#fff' : '#111', WebkitTextStroke: crit ? '0.25vmin #111' : undefined }}>{text}</span>
    </div>
  )
}

// Green "+" bubbles rising off a heal
export function HealSparkles() {
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 7 }} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="absolute font-black text-green-400"
          style={{ left: `${10 + r() * 80}%`, bottom: `${r() * 30}%`, fontSize: `${2.5 + r() * 2.5}vmin`, textShadow: '0 0 1.5vmin #22c55e', animation: `brawl-rise ${0.9 + r() * 0.6}s ease-out ${r() * 0.4}s both` }}>+</span>
      ))}
    </div>
  )
}

// Expanding ring for a shield / focus buff
export function BuffRing({ color = '#38bdf8' }) {
  return (
    <>
      {[0, 0.2].map((d) => (
        <span key={d} className="absolute inset-0 rounded-full pointer-events-none" aria-hidden
          style={{ zIndex: 7, border: `0.6vmin solid ${color}`, boxShadow: `0 0 3vmin ${color}`, animation: `brawl-ring .9s ease-out ${d}s both` }} />
      ))}
    </>
  )
}

// Dust puff (misses, landing)
export function Dust() {
  return (
    <div className="absolute left-1/2 bottom-0 pointer-events-none" style={{ zIndex: 7 }} aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className="absolute rounded-full bg-gray-400/60"
          style={{ width: '4vmin', height: '4vmin', '--dx': `${(i - 3) * 4}vmin`, '--dy': `${-2 - r() * 3}vmin`, animation: `brawl-dust .7s ease-out ${r() * 0.1}s forwards` }} />
      ))}
    </div>
  )
}

// Stars circling the knocked-out fighter's head
export function KoStars() {
  return (
    <div className="absolute left-1/2 top-[8%] pointer-events-none" style={{ zIndex: 7, width: 0, height: 0, animation: 'brawl-orbit 1.4s linear infinite' }} aria-hidden>
      {[0, 120, 240].map((a) => (
        <span key={a} className="absolute text-[4vmin]" style={{ transform: `rotate(${a}deg) translateX(9vmin) rotate(-${a}deg) translate(-50%, -50%)` }}>⭐</span>
      ))}
    </div>
  )
}

// Confetti over the whole popup for the winner
export function Confetti() {
  const colors = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#a78bfa', '#f472b6', '#fff']
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-[2vmin]" style={{ zIndex: 30 }} aria-hidden>
      {Array.from({ length: 60 }, (_, i) => (
        <span key={i} className="absolute top-0"
          style={{
            left: `${r() * 100}%`, width: `${0.8 + r() * 0.9}vmin`, height: `${1.4 + r() * 1.2}vmin`, background: colors[i % colors.length],
            '--sway': `${(r() - 0.5) * 16}vmin`, '--spin': `${360 + r() * 720}deg`,
            animation: `brawl-confetti ${2.2 + r() * 1.8}s cubic-bezier(.3,.6,.6,1) ${r() * 0.8}s both`,
          }} />
      ))}
    </div>
  )
}

// Vitali: cartoon body tech in blue coveralls with a body hammer. Uses his real headshot if he's
// on the crew with a photo, otherwise a drawn face. The hammer arm swings `swings` times
// starting at `swingDelay` s, one strike every `swingEvery` s (the strike lands 60% into a swing).
export function Vitali({ photo, swings = 7, swingDelay = 0.5, swingEvery = 0.3, flip = false }) {
  return (
    <svg viewBox="0 0 200 260" className="w-full h-full overflow-visible" style={{ transform: flip ? 'scaleX(-1)' : undefined }} aria-label="Vitali">
      <defs>
        <clipPath id="vit-face"><circle cx="100" cy="62" r="34" /></clipPath>
        <linearGradient id="vit-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e5e7eb" /><stop offset="1" stopColor="#6b7280" /></linearGradient>
      </defs>
      {/* legs + boots */}
      <rect x="72" y="178" width="22" height="58" rx="6" fill="#1e3a8a" />
      <rect x="106" y="178" width="22" height="58" rx="6" fill="#1e3a8a" />
      <rect x="64" y="230" width="34" height="14" rx="6" fill="#111827" />
      <rect x="102" y="230" width="34" height="14" rx="6" fill="#111827" />
      {/* back arm */}
      <rect x="50" y="108" width="20" height="62" rx="10" fill="#1d4ed8" transform="rotate(12 60 110)" />
      <circle cx="49" cy="172" r="10" fill="#f1c7a5" />
      {/* body (coveralls) */}
      <rect x="62" y="96" width="76" height="96" rx="18" fill="#2563eb" />
      <rect x="80" y="96" width="40" height="40" rx="6" fill="#1d4ed8" />
      <ellipse cx="100" cy="150" rx="22" ry="9" fill="#fff" />
      <text x="100" y="154" textAnchor="middle" fontSize="11" fontWeight="900" fill="#1e3a8a" fontFamily="sans-serif">VITALI</text>
      <rect x="66" y="176" width="68" height="7" rx="3" fill="#1e3a8a" />
      {/* hammer arm (swings from the shoulder) */}
      <g style={{ transformBox: 'view-box', transformOrigin: '134px 108px', animation: `vit-swing ${swingEvery}s ease-in ${swingDelay}s ${swings} both` }}>
        <rect x="126" y="56" width="20" height="58" rx="10" fill="#1d4ed8" />
        <circle cx="136" cy="54" r="10" fill="#f1c7a5" />
        <rect x="132" y="2" width="8" height="58" rx="3" fill="#92400e" />
        <rect x="112" y="-6" width="48" height="16" rx="4" fill="url(#vit-steel)" stroke="#374151" strokeWidth="2" />
        <rect x="108" y="-4" width="8" height="12" rx="2" fill="#9ca3af" />
      </g>
      {/* head */}
      <circle cx="100" cy="62" r="36" fill="#f1c7a5" stroke="#1e3a8a" strokeWidth="3" />
      {photo ? (
        <image href={photo} x="66" y="28" width="68" height="68" clipPath="url(#vit-face)" preserveAspectRatio="xMidYMid slice" />
      ) : (
        <g>
          <path d="M80 54 l12 4 M120 54 l-12 4" stroke="#1f2937" strokeWidth="4" strokeLinecap="round" />
          <circle cx="88" cy="64" r="4" fill="#1f2937" /><circle cx="112" cy="64" r="4" fill="#1f2937" />
          <path d="M84 80 q16 -8 32 0" stroke="#4b2e1a" strokeWidth="7" strokeLinecap="round" fill="none" />
          <path d="M90 88 q10 4 20 0" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" fill="none" />
        </g>
      )}
      {/* cap */}
      <path d="M64 50 q36 -40 72 0 z" fill="#dc2626" />
      <rect x="60" y="46" width="52" height="8" rx="4" fill="#b91c1c" />
    </svg>
  )
}

export const BRAWL_ART_CSS = `
  @keyframes brawl-spark { 0% { transform: translate(-50%, -50%) scale(1); opacity: 1 } 100% { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(.2); opacity: 0 } }
  @keyframes brawl-burst { 0% { transform: translate(-50%, 0) rotate(var(--rot)) scale(.2); opacity: 0 } 18% { transform: translate(-50%, 0) rotate(var(--rot)) scale(1.15); opacity: 1 } 30% { transform: translate(-50%, 0) rotate(var(--rot)) scale(1) } 75% { opacity: 1 } 100% { transform: translate(-50%, -20%) rotate(var(--rot)) scale(.9); opacity: 0 } }
  @keyframes brawl-rise { 0% { transform: translateY(0) scale(.4); opacity: 0 } 25% { opacity: 1; transform: translateY(-3vmin) scale(1) } 100% { transform: translateY(-16vmin) scale(.8); opacity: 0 } }
  @keyframes brawl-ring { 0% { transform: scale(.7); opacity: 1 } 100% { transform: scale(1.6); opacity: 0 } }
  @keyframes brawl-dust { 0% { transform: translate(-50%, 0) scale(.3); opacity: .9 } 100% { transform: translate(calc(-50% + var(--dx)), var(--dy)) scale(1.4); opacity: 0 } }
  @keyframes brawl-orbit { to { transform: rotate(360deg) } }
  @keyframes brawl-confetti { 0% { transform: translate(0, -5vmin) rotate(0); opacity: 1 } 75% { opacity: 1 } 100% { transform: translate(var(--sway), 80vmin) rotate(var(--spin)); opacity: 0 } }
  @keyframes brawl-flash { 0% { opacity: .75 } 100% { opacity: 0 } }
  @keyframes brawl-enter-l { from { transform: translateX(-40vmin) rotate(-20deg); opacity: 0 } to { transform: none; opacity: 1 } }
  @keyframes brawl-enter-r { from { transform: translateX(40vmin) rotate(20deg); opacity: 0 } to { transform: none; opacity: 1 } }
  @keyframes brawl-victory { 0%, 100% { transform: translateY(0) scale(1) } 50% { transform: translateY(-8%) scale(1.06) } }
  @keyframes vit-swing { 0% { transform: rotate(-75deg) } 60% { transform: rotate(38deg) } 100% { transform: rotate(-75deg) } }
  @keyframes vit-in-l { 0% { transform: translateX(-70vmin); opacity: 0 } 14% { transform: translateX(0); opacity: 1 } 86% { transform: translateX(0); opacity: 1 } 100% { transform: translateX(-70vmin); opacity: 0 } }
  @keyframes vit-in-r { 0% { transform: translateX(70vmin); opacity: 0 } 14% { transform: translateX(0); opacity: 1 } 86% { transform: translateX(0); opacity: 1 } 100% { transform: translateX(70vmin); opacity: 0 } }
  @keyframes vit-dent { 0% { transform: translate(-50%, -50%) scale(2.4); opacity: 0 } 30% { transform: translate(-50%, -50%) scale(.9); opacity: 1 } 100% { transform: translate(-50%, -50%) scale(1); opacity: 1 } }
  @keyframes vit-count { 0% { transform: translate(-50%, 0) scale(.3); opacity: 0 } 20% { transform: translate(-50%, -20%) scale(1.3); opacity: 1 } 100% { transform: translate(-50%, -140%) scale(1); opacity: 0 } }
  @keyframes vit-peach { 0% { transform: translate(-50%, 0) scale(0); opacity: 0 } 100% { transform: translate(-50%, 0) scale(1); opacity: 1 } }
`
