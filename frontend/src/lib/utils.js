import { clsx } from 'clsx'

export function cn(...inputs) {
  return clsx(inputs)
}

export function formatDate(dateStr) {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateShort(dateStr) {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatCurrency(cents) {
  if (cents == null) return '—'
  return `$${(cents / 100).toFixed(2)}`
}

export const STAGES = [
  'Unassigned',
  'Teardown',
  'Check-In',
  'Needs Written',
  'Approval',
  'Body',
  'Paint Prep',
  'Paint',
  'Reassembly',
  'Final Supplement',
  'Detail',
  'Delivery',
  'Completed',
]

export const PARTS_STATUSES = {
  missing: { label: 'Parts Missing', color: 'red' },
  acknowledged: { label: 'Acknowledged', color: 'yellow' },
  all_here: { label: 'All Here', color: 'green' },
}

export const FINISH_STATUSES = [
  { value: 'NEEDS_PAINT', label: 'Needs Paint', color: 'blue' },
  { value: 'PAINTED', label: 'Painted', color: 'purple' },
  { value: 'TEXTURED', label: 'Textured', color: 'orange' },
  { value: 'NO_FINISH_NEEDED', label: 'No Finish', color: 'gray' },
]

export function nextFinishStatus(current) {
  const values = FINISH_STATUSES.map((f) => f.value)
  const idx = values.indexOf(current)
  return values[(idx + 1) % values.length]
}

export const SRC_TYPES = ['Return', 'Core Return', 'Supplement', 'Other']

export function formatTimeAgo(dateStr) {
  if (!dateStr) return null
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  return formatDateShort(dateStr)
}

// ── Stage colors ─────────────────────────────────────────────────────────────
// One distinct hue per production stage, used everywhere a stage shows up
// (board card, stage chips, RO list, status log). Stage names are editable in
// the DB, so lookups are case-insensitive with a few aliases, and any stage we
// don't know gets a stable color from the spare list instead of plain gray.
const STAGE_THEMES = {
  unassigned:         { hex: '#64748b', pill: 'bg-slate-600/40 text-slate-200 ring-1 ring-slate-400/40' },
  teardown:           { hex: '#06b6d4', pill: 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/60' },
  'check-in':         { hex: '#0ea5e9', pill: 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60' },
  'we need to write': { hex: '#eab308', pill: 'bg-yellow-500/25 text-yellow-100 ring-1 ring-yellow-400/60' },
  'pending approval': { hex: '#84cc16', pill: 'bg-lime-500/25 text-lime-200 ring-1 ring-lime-400/60' },
  approved:           { hex: '#22c55e', pill: 'bg-green-500/30 text-green-100 ring-1 ring-green-400/70' },
  hbm:                { hex: '#ec4899', pill: 'bg-pink-500/25 text-pink-200 ring-1 ring-pink-400/60' },
  body:               { hex: '#f97316', pill: 'bg-orange-500/25 text-orange-200 ring-1 ring-orange-400/60' },
  'paint prep':       { hex: '#d946ef', pill: 'bg-fuchsia-500/25 text-fuchsia-200 ring-1 ring-fuchsia-400/60' },
  paint:              { hex: '#6366f1', pill: 'bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/60' },
  reassembly:         { hex: '#3b82f6', pill: 'bg-blue-500/25 text-blue-200 ring-1 ring-blue-400/60' },
  'final supplement': { hex: '#f43f5e', pill: 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/60' },
  detail:             { hex: '#14b8a6', pill: 'bg-teal-500/25 text-teal-200 ring-1 ring-teal-400/60' },
  delivery:           { hex: '#10b981', pill: 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60' },
  completed:          { hex: '#22c55e', pill: 'bg-green-500/30 text-green-100 ring-1 ring-green-400/60' },
}
const STAGE_ALIASES = {
  'needs written': 'we need to write', 'need to write': 'we need to write', 'write estimate': 'we need to write',
  'approval': 'pending approval', 'pending': 'pending approval', 'checkin': 'check-in', 'check in': 'check-in', 'final supp': 'final supplement', 'prep': 'paint prep',
  'reassembly ': 'reassembly', 'complete': 'completed', '': 'unassigned', 'null': 'unassigned', 'undefined': 'unassigned',
}
const SPARE_THEMES = [
  { hex: '#f59e0b', pill: 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60' },
  { hex: '#ef4444', pill: 'bg-red-500/25 text-red-200 ring-1 ring-red-400/60' },
  { hex: '#a855f7', pill: 'bg-purple-500/25 text-purple-200 ring-1 ring-purple-400/60' },
  { hex: '#78716c', pill: 'bg-stone-500/30 text-stone-200 ring-1 ring-stone-400/60' },
]

// The "Pending Approval" stage (older name: "Approval")
export const isPendingApprovalStage = (name) => ['pending approval', 'approval'].includes(String(name || '').trim().toLowerCase())

export function stageTheme(name) {
  const k = String(name || '').trim().toLowerCase()
  const key = STAGE_ALIASES[k] ?? k
  if (STAGE_THEMES[key]) return STAGE_THEMES[key]
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return SPARE_THEMES[h % SPARE_THEMES.length]
}

// Tailwind classes per production stage (bg + text + ring). Kept as an object-like
// lookup so existing `STAGE_COLORS[stage] || fallback` code picks up the new colors.
export const STAGE_COLORS = new Proxy({}, {
  get: (_, prop) => (typeof prop === 'string' ? stageTheme(prop).pill : undefined),
})
