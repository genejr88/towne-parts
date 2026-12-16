import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronLeft, ChevronRight, ChevronDown, Car, FileText, Check, ClipboardList, X, Clock, Truck,
  Search, Package, CheckCircle2, XCircle, User, Shield, AlertTriangle, Wrench, Pencil,
  ExternalLink, DollarSign, FilePlus, Warehouse, Activity, ListTodo, CheckSquare, Bell, Sparkles,
  Minus, Plus, Undo2, Loader2, PackageX,
} from 'lucide-react'
import toast from 'react-hot-toast'
import api, { productionApi, partsApi, rosApi, supplementsApi, tasksApi, techniciansApi, stagesApi, useStages } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { STAGES, STAGE_COLORS, stageTheme, formatTimeAgo } from '@/lib/utils'
import { urgency, fmtDay, dateInput, TONE } from '@/lib/chase'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import Textarea from '@/components/ui/Textarea'
import CustomerInsuranceFields from '@/components/CustomerInsuranceFields'
import { useLogHbmView, HbmViewsButton } from '@/components/HbmViews'

// Card gradient based on flags / parts status. Flag priority: prestorage > totalLoss > HBM > BMW > parts status
function cardBg(partsStatus, isTotalLoss, totalLossReleased, prestorageActive, isHBM, isBmw) {
  if (prestorageActive)                 return 'from-orange-950 to-amber-900/30'
  if (isTotalLoss && totalLossReleased) return 'from-emerald-950 to-gray-900'
  if (isTotalLoss)                      return 'from-purple-950 to-purple-900/60'
  if (isHBM)                            return 'from-pink-950/70 to-fuchsia-950/40'
  if (isBmw)                            return 'from-blue-950/60 to-sky-950/30'
  if (partsStatus === 'NO_PARTS')       return 'from-violet-950/50 to-gray-900'
  if (partsStatus === 'MISSING')        return 'from-red-950/60 to-gray-900'
  if (partsStatus === 'ACKNOWLEDGED')   return 'from-amber-950/40 to-gray-900'
  if (partsStatus === 'ALL_HERE')       return 'from-emerald-950/40 to-gray-900'
  return 'from-gray-800 to-gray-900'
}

// Top accent stripe gradient — primary visual identity for the card
function statusStripe(partsStatus, isTotalLoss, totalLossReleased, prestorageActive, isHBM, isBmw) {
  if (prestorageActive)                 return 'from-orange-500 via-amber-400 to-orange-500'
  if (isTotalLoss && totalLossReleased) return 'from-emerald-500 via-emerald-400 to-emerald-500'
  if (isTotalLoss)                      return 'from-purple-500 via-fuchsia-500 to-purple-500'
  if (isHBM)                            return 'from-pink-500 via-fuchsia-500 to-pink-500'
  if (isBmw)                            return 'from-blue-500 via-sky-400 to-blue-500'
  if (partsStatus === 'NO_PARTS')       return 'from-violet-500 via-purple-400 to-violet-500'
  if (partsStatus === 'MISSING')        return 'from-red-500 via-rose-500 to-red-500'
  if (partsStatus === 'ACKNOWLEDGED')   return 'from-amber-500 via-yellow-500 to-amber-500'
  if (partsStatus === 'ALL_HERE')       return 'from-emerald-500 via-teal-400 to-emerald-500'
  return 'from-gray-600 via-gray-500 to-gray-600'
}

// Inline status dot+label config
const STATUS_CONFIG = {
  NO_PARTS:     { label: 'No Parts',          dot: 'bg-violet-400 shadow-violet-400/60',   text: 'text-violet-300' },
  MISSING:      { label: 'Parts Missing',     dot: 'bg-red-400 shadow-red-400/60',         text: 'text-red-300' },
  ACKNOWLEDGED: { label: 'Acknowledged',      dot: 'bg-amber-400 shadow-amber-400/60',     text: 'text-amber-300' },
  ALL_HERE:     { label: 'All Parts In',      dot: 'bg-emerald-400 shadow-emerald-400/60', text: 'text-emerald-300' },
}

// Compute the *real* parts status from the parts array — defends against stale
// DB values (the partsStatus column can drift if it's set directly via PUT /api/ros).
function effectivePartsStatus(ro, noParts = ro?.noPartsRequired) {
  if (noParts) return 'NO_PARTS'
  if (!ro?.parts || ro.parts.length === 0) return ro?.partsStatus || 'MISSING'
  const allReceived = ro.parts.every((p) => p.isReceived)
  if (allReceived) return 'ALL_HERE'
  // If parts are still pending, preserve ACKNOWLEDGED (a manual UI state) — otherwise MISSING
  if (ro.partsStatus === 'ACKNOWLEDGED') return 'ACKNOWLEDGED'
  return 'MISSING'
}

// ETA summary for the parts still out on an RO: { tone, label } or null when nothing is out
function partsEta(parts) {
  const out = (parts || []).filter((p) => !p.isReceived)
  if (!out.length) return null
  const late = out.filter((p) => urgency(p).key === 'late' && p.etaDate)
  if (late.length) return { tone: 'red', label: `${late.length} part${late.length === 1 ? '' : 's'} past ETA` }
  const withEta = out.filter((p) => p.etaDate)
  const noEta = out.length - withEta.length
  if (!withEta.length) return { tone: 'gray', label: 'No ETA yet' }
  const last = withEta.reduce((a, b) => (new Date(b.etaDate) > new Date(a.etaDate) ? b : a))
  const u = urgency(last)
  const when = u.key === 'soon' ? u.label.replace('Due ', '') : fmtDay(last.etaDate)
  return { tone: noEta ? 'amber' : (u.key === 'soon' ? 'amber' : 'ok'), label: `All in by ${when}${noEta ? ` · ${noEta} no ETA` : ''}` }
}

function StatusPulse({ status }) {
  const cfg = STATUS_CONFIG[status]
  if (!cfg) return null
  return (
    <div className="flex items-center gap-1.5">
      <span className="relative flex h-2 w-2">
        <span className={`absolute inset-0 rounded-full ${cfg.dot} opacity-60 animate-ping`} />
        <span className={`relative rounded-full h-2 w-2 ${cfg.dot} shadow-[0_0_8px_currentColor]`} />
      </span>
      <span className={`text-[10px] font-bold uppercase tracking-[0.12em] ${cfg.text}`}>{cfg.label}</span>
    </div>
  )
}

// Typography-based insurance label — clean, no logos until we revisit
function InsuranceText({ name }) {
  if (!name) return null
  return (
    <div className="text-right shrink-0 max-w-[150px] border-l-2 border-gray-700/60 pl-2.5 py-0.5">
      <p className="text-[8px] font-black uppercase tracking-[0.22em] text-gray-600 leading-none">
        Insured by
      </p>
      <p className="text-[13px] font-black uppercase tracking-[0.04em] text-gray-100 leading-tight mt-1 truncate">
        {name}
      </p>
    </div>
  )
}

// Storage total: $125/day days 1-5, $175/day day 6+
function calcStorageTotal(startDateISO) {
  if (!startDateISO) return 0
  const start = new Date(startDateISO)
  start.setHours(0, 0, 0, 0)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const days = Math.max(0, Math.floor((now - start) / (1000 * 60 * 60 * 24)))
  if (days === 0) return 0
  if (days <= 5) return days * 125
  return 5 * 125 + (days - 5) * 175
}

function PrestorageIndicator({ ro }) {
  if (!ro.prestorageLetterDate) return null
  const graceOver = ro.prestorageStartDate && new Date() >= new Date(ro.prestorageStartDate)
  const letterDate = new Date(ro.prestorageLetterDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const total = calcStorageTotal(ro.prestorageStartDate)

  if (graceOver) {
    return (
      <div className="border border-orange-500/50 rounded-lg px-2 py-1.5 bg-orange-950/40 text-right min-w-[110px]">
        <p className="text-[8px] font-black uppercase tracking-wider text-orange-400 leading-none">
          Supp Filed {letterDate}
        </p>
        <p className="text-[15px] font-black text-orange-200 leading-tight mt-0.5">
          ${total.toLocaleString()}
        </p>
        <p className="text-[7px] font-bold uppercase tracking-widest text-orange-500">accrued</p>
      </div>
    )
  }

  return (
    <p className="text-[9px] font-bold text-yellow-400/90 text-right leading-none">
      Supp Filed {letterDate}
    </p>
  )
}

const TOTALS_BASE = 'https://totals.towneapps.com'

const FINISH_CONFIG = {
  NEEDS_PAINT: { label: 'Needs Paint', color: 'bg-orange-500/20 border-orange-500/50 text-orange-300' },
  PAINTED:     { label: 'Painted',     color: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' },
  TEXTURED:    { label: 'Textured',    color: 'bg-sky-500/20 border-sky-500/50 text-sky-300' },
}

function FinishTags({ parts }) {
  if (!parts?.length) return null
  const counts = {}
  for (const p of parts) {
    if (p.finishStatus && p.finishStatus !== 'NO_FINISH_NEEDED') {
      counts[p.finishStatus] = (counts[p.finishStatus] || 0) + 1
    }
  }
  const entries = Object.entries(counts)
  if (!entries.length) return null
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {entries.map(([status, count]) => {
        const cfg = FINISH_CONFIG[status]
        if (!cfg) return null
        return (
          <span key={status} className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cfg.color}`}>
            {cfg.label}{count > 1 ? ` ×${count}` : ''}
          </span>
        )
      })}
    </div>
  )
}

// ── Totals Job Badge ──────────────────────────────────────────────────────────
function TotalsJobBadge({ jobId }) {
  const { data, isLoading } = useQuery({
    queryKey: ['totals-job', jobId],
    queryFn: async () => {
      const res = await fetch(`${TOTALS_BASE}/api/jobs/${jobId}/summary`)
      if (!res.ok) throw new Error('Failed to fetch')
      const json = await res.json()
      return json.data
    },
    enabled: !!jobId,
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

  const openJob = () => window.open(`${TOTALS_BASE}/jobs/${jobId}`, '_blank')

  if (isLoading) {
    return (
      <div className="mt-4 rounded-xl bg-purple-900/30 border border-purple-700/40 px-4 py-3 flex items-center gap-2 text-sm text-purple-400">
        <Spinner size="sm" /> Loading invoice…
      </div>
    )
  }

  if (!data) return null

  const fmt = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  return (
    <button
      onClick={openJob}
      className="w-full mt-4 rounded-xl border transition-all text-left group"
      style={{
        background: data.paid
          ? 'rgba(16,185,129,0.08)'
          : data.hasCharges
          ? 'rgba(139,92,246,0.08)'
          : 'rgba(75,85,99,0.15)',
        borderColor: data.paid
          ? 'rgba(16,185,129,0.35)'
          : data.hasCharges
          ? 'rgba(139,92,246,0.35)'
          : 'rgba(75,85,99,0.4)',
      }}
    >
      <div className="px-4 py-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
            <DollarSign size={11} /> Totals Invoice
          </span>
          <ExternalLink size={12} className="text-purple-400 opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        {data.hasCharges ? (
          <div className="flex items-end justify-between">
            <span className="text-2xl font-black tracking-tight text-white">{fmt(data.total)}</span>
            {data.paid ? (
              <span className="text-xs font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">PAID</span>
            ) : (
              <span className="text-xs font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full">UNPAID</span>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-400 italic">No invoice generated yet — tap to open in Totals</p>
        )}
      </div>
    </button>
  )
}

// ── Customer / Insurance Edit Sheet ──────────────────────────────────────────
function CustomerEditSheet({ open, onClose, ro }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({})

  useEffect(() => {
    if (open && ro) {
      setForm({
        // RO identity
        roNumber:         ro.roNumber          || '',
        isBmw:            ro.isBmw             || false,
        // Customer / Owner
        ownerName:        ro.ownerName        || '',
        ownerPhone:       ro.ownerPhone       || '',
        ownerPhone2:      ro.ownerPhone2      || '',
        ownerEmail:       ro.ownerEmail       || '',
        // Insurance
        insuranceCompany: ro.insuranceCompany || '',
        claimNumber:      ro.claimNumber      || '',
        policyNumber:     ro.policyNumber     || '',
        adjusterName:     ro.adjusterName     || '',
        adjusterPhone:    ro.adjusterPhone    || '',
        deductible:       ro.deductible != null ? String(ro.deductible) : '',
        dateOfLoss:       ro.dateOfLoss ? new Date(ro.dateOfLoss).toISOString().slice(0, 10) : '',
      })
    }
  }, [open, ro])

  const mutation = useMutation({
    mutationFn: (data) => rosApi.update(ro.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      toast.success('Customer info saved')
      onClose()
    },
    onError: (err) => toast.error(err.message || 'Failed to save'),
  })

  const handleChange = (field, val) => setForm((prev) => ({ ...prev, [field]: val }))

  const handleSave = () => {
    const data = { ...form }
    if (data.deductible !== '') data.deductible = parseFloat(data.deductible) || 0
    else data.deductible = null
    // Empty date strings → null on the backend
    if (!data.dateOfLoss) data.dateOfLoss = null
    mutation.mutate(data)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-700/60 rounded-t-2xl max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2">
                <Pencil size={16} className="text-blue-400" />
                <h2 className="text-base font-bold text-gray-100">Edit RO — #{ro?.roNumber}</h2>
              </div>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* RO identity — number + BMW flag */}
              <div className="bg-gray-800/40 border border-gray-700/50 rounded-2xl p-3 space-y-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">
                    RO Number
                  </label>
                  <input
                    type="text"
                    value={form.roNumber || ''}
                    onChange={(e) => handleChange('roNumber', e.target.value)}
                    placeholder="e.g. 5672"
                    className="w-full bg-gray-900/70 border border-gray-700/60 focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/20 rounded-xl px-3.5 py-2.5 text-sm text-gray-100 font-mono placeholder-gray-500 outline-none transition-all"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleChange('isBmw', !form.isBmw)}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl p-3 border transition-all ${
                    form.isBmw
                      ? 'bg-blue-950/50 border-blue-500/60 shadow-lg shadow-blue-900/20'
                      : 'bg-gray-900/40 border-gray-700/50 hover:border-gray-600'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-12 h-6 rounded-full transition-colors relative flex items-center shrink-0 ${
                      form.isBmw ? 'bg-blue-500' : 'bg-gray-700'
                    }`}>
                      <motion.div
                        animate={{ x: form.isBmw ? 24 : 2 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                        className="w-5 h-5 bg-white rounded-full shadow-md absolute"
                      />
                    </div>
                    <div className="text-left">
                      <p className={`text-sm font-bold ${form.isBmw ? 'text-blue-300' : 'text-gray-200'}`}>
                        BMW Job
                      </p>
                      <p className="text-[10px] text-gray-500">Flag this RO as a BMW certified job</p>
                    </div>
                  </div>
                </button>
              </div>

              <CustomerInsuranceFields
                form={form}
                onChange={handleChange}
                showHeaders={true}
                density="compact"
              />
            </div>

            <div className="shrink-0 p-4 border-t border-gray-800/60">
              <button
                onClick={handleSave}
                disabled={mutation.isPending}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
              >
                {mutation.isPending ? <Spinner size="sm" /> : <Check size={15} />}
                Save Changes
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── Supplement Quick-Note Bubbles ─────────────────────────────────────────────
const SUPP_PRESETS = ['PPD', 'Alignment', 'Scans', 'Calibrations', 'Scans & Calibrations', 'New Part']

function SupplementBubbles({ value, onChange }) {
  const [customInput, setCustomInput] = useState('')
  const [showCustom, setShowCustom] = useState(false)

  // Parse current value into active tags
  const tags = value ? value.split(',').map(t => t.trim()).filter(Boolean) : []

  const toggleTag = (tag) => {
    if (tags.includes(tag)) {
      onChange(tags.filter(t => t !== tag).join(', '))
    } else {
      onChange([...tags, tag].join(', '))
    }
  }

  const addCustom = () => {
    const trimmed = customInput.trim()
    if (!trimmed) return
    if (!tags.includes(trimmed)) {
      onChange([...tags, trimmed].join(', '))
    }
    setCustomInput('')
    setShowCustom(false)
  }

  const removeTag = (tag) => {
    onChange(tags.filter(t => t !== tag).join(', '))
  }

  return (
    <div className="space-y-3">
      {/* Preset bubbles */}
      <div className="flex flex-wrap gap-2">
        {SUPP_PRESETS.map(preset => {
          const active = tags.includes(preset)
          return (
            <button
              key={preset}
              type="button"
              onClick={() => toggleTag(preset)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                active
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-amber-500/40 hover:text-gray-200'
              }`}
            >
              {active && <span className="mr-1">✓</span>}
              {preset}
            </button>
          )
        })}
        {/* Custom bubble trigger */}
        <button
          type="button"
          onClick={() => setShowCustom(s => !s)}
          className="px-3 py-1.5 rounded-full text-xs font-semibold border bg-gray-800 border-dashed border-gray-600 text-gray-500 hover:border-amber-500/40 hover:text-gray-200 transition-all"
        >
          + Custom
        </button>
      </div>

      {/* Custom input */}
      <AnimatePresence>
        {showCustom && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex gap-2">
              <input
                autoFocus
                type="text"
                value={customInput}
                onChange={e => setCustomInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addCustom(); if (e.key === 'Escape') setShowCustom(false) }}
                placeholder="Type custom note..."
                className="flex-1 bg-gray-900/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-amber-500/50"
              />
              <button
                type="button"
                onClick={addCustom}
                className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-semibold hover:bg-amber-500/30 transition-colors"
              >
                Add
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active tags display */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map(tag => (
            <span
              key={tag}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium"
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="text-amber-400/60 hover:text-amber-300 ml-0.5 transition-colors"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Technician Bubbles ────────────────────────────────────────────────────────
function TechBubbles({ value, onChange }) {
  const { data: techs } = useQuery({
    queryKey: ['technicians'],
    queryFn: () => techniciansApi.list(),
    staleTime: 60_000,
  })

  // Always include the currently-assigned tech even if missing/inactive in the list
  const names = (techs || []).map((t) => t.name)
  if (value && !names.includes(value)) names.push(value)

  return (
    <div className="flex flex-wrap gap-2">
      {names.length === 0 && (
        <p className="text-xs text-gray-500 italic">No technicians configured — add some in Admin.</p>
      )}
      {names.map((tech) => {
        const active = value === tech
        return (
          <button
            key={tech}
            type="button"
            onClick={() => onChange(active ? '' : tech)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              active
                ? 'bg-blue-500/20 border-blue-500/60 text-blue-300'
                : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-blue-500/40 hover:text-gray-200'
            }`}
          >
            {active && <span className="mr-1">✓</span>}
            {tech}
          </button>
        )
      })}
    </div>
  )
}

// ── Stage Bubbles (used inline in the action bar accordion) ──────────────────
function StageBubbles({ value, onChange }) {
  const stages = useStages()

  return (
    <div className="flex flex-wrap gap-2">
      {stages.map((stage) => {
        const active = value === stage
        const colorClass = STAGE_COLORS[stage] || 'bg-gray-600/50 text-gray-300'
        return (
          <button
            key={stage}
            type="button"
            onClick={() => onChange(stage)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              active
                ? `${colorClass} border-transparent ring-2 ring-white/20`
                : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-blue-500/40 hover:text-gray-200'
            }`}
          >
            {active && <span className="mr-1">✓</span>}
            {stage}
          </button>
        )
      })}
    </div>
  )
}

// ── Parts Sheet ──────────────────────────────────────────────────────────────
// Tiny authenticated thumbnail — fetches the part photo via API w/ JWT
function PartThumb({ photoId, filename }) {
  const [blobUrl, setBlobUrl] = useState(null)
  const [errored, setErrored] = useState(false)
  useEffect(() => {
    let url = null
    api.get(`/parts/photos/${photoId}/file`, { responseType: 'blob' })
      .then((res) => { url = URL.createObjectURL(res.data); setBlobUrl(url) })
      .catch(() => setErrored(true))
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [photoId])
  if (errored) return (
    <div className="w-16 h-16 rounded-lg bg-gray-800 border border-gray-700 flex items-center justify-center shrink-0">
      <XCircle size={14} className="text-gray-600" />
    </div>
  )
  if (!blobUrl) return (
    <div className="w-16 h-16 rounded-lg bg-gray-700/40 border border-gray-700 animate-pulse shrink-0" />
  )
  return (
    <a href={blobUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
      <img
        src={blobUrl}
        alt={filename || 'Part photo'}
        className="w-16 h-16 object-cover rounded-lg border border-gray-700 hover:border-blue-400 transition-colors"
      />
    </a>
  )
}

// Check-in controls for one part on the board's parts sheet. Uses the same part update
// as the RO page, so the part's history records who checked it in (or took it back out).
function PartCheckIn({ p, busy, onSet }) {
  const qty = p.qty || 1
  const got = p.isReceived ? qty : Math.min(p.qtyReceived || 0, qty)
  const btn = 'h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors disabled:opacity-40'
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {qty > 1 && (
        <div className="flex items-center rounded-lg bg-gray-800/80 border border-gray-700">
          <button disabled={busy || got <= 0} onClick={() => onSet({ qtyReceived: got - 1 })}
            className="w-8 h-9 flex items-center justify-center text-gray-300 hover:text-white disabled:opacity-30" aria-label="One less here">
            <Minus size={14} />
          </button>
          <span className="text-xs font-bold text-gray-100 tabular-nums w-11 text-center">{got}/{qty}</span>
          <button disabled={busy || got >= qty} onClick={() => onSet({ qtyReceived: got + 1 })}
            className="w-8 h-9 flex items-center justify-center text-gray-300 hover:text-white disabled:opacity-30" aria-label="One more here">
            <Plus size={14} />
          </button>
        </div>
      )}
      {p.isReceived ? (
        <button disabled={busy} onClick={() => onSet({ isReceived: false })}
          className={`${btn} px-2.5 bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500`} title="Mark not here">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />} Not here
        </button>
      ) : (
        <button disabled={busy} onClick={() => onSet({ isReceived: true })}
          className={`${btn} px-3 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/40`} title="Check in">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} />} Here
        </button>
      )}
    </div>
  )
}

// ETA picker: one tap on a day chip saves it; the date box only saves on "Set".
// (A bare <input type="date"> that saved on change fired on every keystroke.)
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function etaChoices() {
  const out = []
  const d = new Date()
  for (let i = 1; out.length < 6 && i < 14; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)
    if (x.getDay() === 0) continue // no Sunday deliveries
    out.push({
      value: ymd(x),
      top: i === 1 ? 'Tmrw' : x.toLocaleDateString('en-US', { weekday: 'short' }),
      bottom: `${x.getMonth() + 1}/${x.getDate()}`,
    })
  }
  return out
}
function EtaPicker({ value, busy, onPick, title = 'ETA', startOpen = false, onClose }) {
  const [open, setOpen] = useState(startOpen)
  const [custom, setCustom] = useState(value || '')
  useEffect(() => { if (open) setCustom(value || '') }, [open, value])
  const close = () => { setOpen(false); onClose?.() }
  const pick = (v) => { onPick(v); close() }
  if (!open) {
    return (
      <button type="button" disabled={busy} onClick={() => setOpen(true)}
        className={`mt-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold border transition-colors disabled:opacity-50 ${
          value ? 'bg-sky-500/15 border-sky-500/40 text-sky-200 hover:bg-sky-500/25' : 'bg-gray-800/70 border-dashed border-gray-600 text-gray-400 hover:text-gray-200 hover:border-sky-500/50'
        }`}>
        {busy ? <Loader2 size={12} className="animate-spin" /> : <Clock size={12} />}
        {value ? `${title} ${fmtDay(value)} · change` : `Set ${title}`}
      </button>
    )
  }
  return (
    <div className="mt-2 rounded-xl bg-gray-950/70 border border-sky-900/50 p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase tracking-[0.14em] text-sky-300">{title} — tap a day</span>
        <button type="button" onClick={close} className="text-gray-500 hover:text-gray-300 p-0.5"><X size={14} /></button>
      </div>
      <div className="grid grid-cols-6 gap-1.5">
        {etaChoices().map((c) => (
          <button key={c.value} type="button" disabled={busy} onClick={() => pick(c.value)}
            className={`flex flex-col items-center justify-center h-12 rounded-lg border text-center transition-colors disabled:opacity-50 ${
              value === c.value ? 'bg-sky-500 border-sky-400 text-white' : 'bg-gray-800 border-gray-700 text-gray-200 hover:border-sky-500/60 hover:bg-gray-700 active:bg-sky-600'
            }`}>
            <span className="text-[10px] font-bold uppercase leading-none opacity-80">{c.top}</span>
            <span className="text-sm font-black tabular-nums leading-tight mt-1">{c.bottom}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-gray-500">Other date</span>
        <input type="date" value={custom} onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && custom) pick(custom) }}
          className="bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-xs font-semibold text-gray-100 [color-scheme:dark] focus:outline-none focus:border-sky-500/60" />
        <button type="button" disabled={!custom || busy || custom === value} onClick={() => pick(custom)}
          className="h-7 px-3 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40">Set</button>
        {value && (
          <button type="button" disabled={busy} onClick={() => pick(null)}
            className="ml-auto h-7 px-2.5 rounded-lg text-xs font-semibold text-gray-400 hover:text-red-300 border border-gray-700 hover:border-red-500/40">Clear ETA</button>
        )}
      </div>
    </div>
  )
}

function PartsSheetRow({ p, tone, canEdit, busy, onSet }) {
  return (
    <div className={tone === 'pending' ? 'bg-red-950/30 border border-red-900/40 rounded-lg px-3 py-2' : 'bg-emerald-950/30 border border-emerald-900/40 rounded-lg px-3 py-2'}>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-gray-200">{p.description || '(no description)'}</p>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {p.partNumber && <span className="text-xs text-gray-500">#{p.partNumber}</span>}
            {p.qty > 1 && <span className="text-xs text-gray-500">Qty: {p.qty}</span>}
            {p.hasCore && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300">
                Core
              </span>
            )}
            {p.isReceived && p.receivedBy && <span className="text-[11px] text-emerald-600">in · {p.receivedBy}</span>}
            {!p.isReceived && (() => {
              const u = urgency(p)
              return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${TONE[u.tone]}`}>{u.label}</span>
            })()}
          </div>
        </div>
        {canEdit && <PartCheckIn p={p} busy={busy} onSet={onSet} />}
      </div>
      {canEdit && !p.isReceived && (
        <EtaPicker value={dateInput(p.etaDate)} busy={busy} onPick={(v) => onSet({ etaDate: v })} />
      )}
      {p.photos && p.photos.length > 0 && (
        <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
          {p.photos.map((photo) => (
            <PartThumb key={photo.id} photoId={photo.id} filename={photo.originalFilename} />
          ))}
        </div>
      )}
    </div>
  )
}

function PartsSheet({ open, onClose, parts, roNumber, roId, canEdit }) {
  const queryClient = useQueryClient()
  const [busyId, setBusyId] = useState(null)
  const received = parts.filter((p) => p.isReceived)
  const pending  = parts.filter((p) => !p.isReceived)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['production'] })
    queryClient.invalidateQueries({ queryKey: ['parts-activity'] })
  }
  const setPart = useMutation({
    mutationFn: ({ id, patch }) => partsApi.update(id, patch),
    onMutate: ({ id }) => setBusyId(id),
    onSuccess: refresh,
    onError: (err) => toast.error(err?.response?.data?.error || err.message || 'Could not update part'),
    onSettled: () => setBusyId(null),
  })
  const allHere = useMutation({
    mutationFn: () => partsApi.bulkReceived(roId),
    onMutate: () => setBusyId('all'),
    onSuccess: () => { toast.success('All parts checked in'); refresh() },
    onError: (err) => toast.error(err?.response?.data?.error || err.message || 'Could not check in parts'),
    onSettled: () => setBusyId(null),
  })
  const setAllEtas = useMutation({
    mutationFn: async (eta) => { for (const p of pending) await partsApi.update(p.id, { etaDate: eta }) },
    onMutate: () => setBusyId('all'),
    onSuccess: (_, eta) => { toast.success(`ETA ${fmtDay(eta)} set on ${pending.length} part${pending.length === 1 ? '' : 's'}`); refresh() },
    onError: (err) => { toast.error(err?.response?.data?.error || err.message || 'Could not set ETA'); refresh() },
    onSettled: () => setBusyId(null),
  })
  const row = (p, tone) => (
    <PartsSheetRow key={p.id} p={p} tone={tone} canEdit={canEdit}
      busy={busyId === p.id || busyId === 'all'}
      onSet={(patch) => setPart.mutate({ id: p.id, patch })} />
  )

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-700/60 rounded-t-2xl max-h-[75vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Package size={17} className="text-blue-400 shrink-0" />
                <h2 className="text-base font-bold text-gray-100 truncate">Parts — RO #{roNumber}</h2>
                {parts.length > 0 && <span className="text-xs text-gray-500 shrink-0">{received.length} of {parts.length} here</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canEdit && pending.length > 0 && roId && (
                  <button
                    disabled={busyId !== null}
                    onClick={() => { if (window.confirm(`Check in all ${pending.length} remaining part${pending.length === 1 ? '' : 's'} on RO #${roNumber}?`)) allHere.mutate() }}
                    className="h-8 px-3 rounded-lg text-xs font-bold bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 disabled:opacity-40 flex items-center gap-1"
                  >
                    {busyId === 'all' ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} All here
                  </button>
                )}
                <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {pending.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-red-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <XCircle size={13} /> Missing / Not Received ({pending.length})
                  </p>
                  {canEdit && pending.length > 1 && (
                    <div className="mb-2 rounded-lg bg-blue-950/30 border border-blue-900/40 px-3 pt-1 pb-2">
                      <EtaPicker title={`ETA for all ${pending.length} missing`} value="" busy={busyId === 'all'}
                        onPick={(v) => { if (v) setAllEtas.mutate(v) }} />
                    </div>
                  )}
                  <div className="space-y-1.5">{pending.map((p) => row(p, 'pending'))}</div>
                </div>
              )}

              {received.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <CheckCircle2 size={13} /> Received ({received.length})
                  </p>
                  <div className="space-y-1.5">{received.map((p) => row(p, 'received'))}</div>
                </div>
              )}

              {parts.length === 0 && (
                <p className="text-center text-gray-500 text-sm py-8">No parts on this RO</p>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── Parts Activity Sheet ──────────────────────────────────────────────────────
function PartsActivitySheet({ open, onClose }) {
  const navigate = useNavigate()

  const { data: logs, isLoading } = useQuery({
    queryKey: ['parts-activity'],
    queryFn: () => productionApi.partsActivity(2),
    enabled: open,
    refetchInterval: open ? 20_000 : false,
  })

  // Group logs by calendar date
  const grouped = useMemo(() => {
    if (!logs?.length) return []
    const map = {}
    for (const log of logs) {
      const dateKey = new Date(log.createdAt).toLocaleDateString('en-US', {
        weekday: 'long', month: 'short', day: 'numeric',
      })
      if (!map[dateKey]) map[dateKey] = []
      map[dateKey].push(log)
    }
    return Object.entries(map)
  }, [logs])

  const handleItemClick = (log) => {
    onClose()
    navigate(`/ros/${log.ro?.id}`)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-700/60 rounded-t-2xl max-h-[80vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2">
                <Package size={17} className="text-emerald-400" />
                <h2 className="text-base font-bold text-gray-100">Parts Check-In Activity</h2>
              </div>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {isLoading && (
                <div className="flex justify-center py-10"><Spinner size="lg" /></div>
              )}

              {!isLoading && grouped.length === 0 && (
                <div className="text-center py-10 text-gray-500">
                  <Package size={32} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No parts checked in yet</p>
                </div>
              )}

              {grouped.map(([date, entries]) => (
                <div key={date}>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">{date}</p>
                  <div className="space-y-2">
                    {entries.map((log) => (
                      <button
                        key={log.id}
                        onClick={() => handleItemClick(log)}
                        className="w-full text-left bg-gray-800/60 border border-gray-700/40 rounded-xl px-3.5 py-3 hover:bg-gray-700/60 active:bg-gray-700 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                              <span className="text-sm font-bold text-gray-100 font-mono">{log.ro?.roNumber}</span>
                              {log.ro && (
                                <span className="text-xs text-gray-400 truncate">
                                  {[log.ro.vehicleYear, log.ro.vehicleMake, log.ro.vehicleModel].filter(Boolean).join(' ')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-400 truncate pl-5">{log.message}</p>
                          </div>
                          <span className="text-xs text-gray-600 shrink-0 flex items-center gap-1 mt-0.5">
                            <Clock size={10} />
                            {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── HBM Activity Feed Sheet ──────────────────────────────────────────────────
function HbmFeedSheet({ open, onClose, onSeen }) {
  const navigate = useNavigate()

  const { data: updates, isLoading } = useQuery({
    queryKey: ['hbm-feed'],
    queryFn: () => productionApi.hbmFeed(30),
    enabled: open,
    refetchInterval: open ? 15_000 : false,
  })

  // Mark feed as seen whenever the sheet is open and data arrives
  useEffect(() => {
    if (open && updates?.length) {
      const newest = updates[0]?.createdAt
      if (newest) onSeen?.(newest)
    }
  }, [open, updates, onSeen])

  // Group by date
  const grouped = useMemo(() => {
    if (!updates?.length) return []
    const map = {}
    for (const u of updates) {
      const dateKey = new Date(u.createdAt).toLocaleDateString('en-US', {
        weekday: 'long', month: 'short', day: 'numeric',
      })
      if (!map[dateKey]) map[dateKey] = []
      map[dateKey].push(u)
    }
    return Object.entries(map)
  }, [updates])

  const handleClick = (u) => {
    onClose()
    if (u.ro?.id) navigate(`/ros/${u.ro.id}`)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-pink-700/40 rounded-t-2xl max-h-[80vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2">
                <Wrench size={17} className="text-pink-400" />
                <h2 className="text-base font-bold text-gray-100">HBM Board Activity</h2>
              </div>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {isLoading && (
                <div className="flex justify-center py-10"><Spinner size="lg" /></div>
              )}

              {!isLoading && grouped.length === 0 && (
                <div className="text-center py-10 text-gray-500">
                  <Wrench size={32} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No HBM activity yet</p>
                  <p className="text-xs mt-1">Updates to HBM-flagged vehicles will appear here</p>
                </div>
              )}

              {grouped.map(([date, entries]) => (
                <div key={date}>
                  <p className="text-xs font-bold text-pink-400/80 uppercase tracking-wider mb-2">{date}</p>
                  <div className="space-y-2">
                    {entries.map((u) => {
                      const veh = [u.ro?.vehicleYear, u.ro?.vehicleMake, u.ro?.vehicleModel].filter(Boolean).join(' ')
                      const fields = []
                      if (u.stage) fields.push({ k: 'Stage', v: u.stage })
                      if (u.statusNote) {
                        // Note field stores the full running log — show only the most recent entry
                        const latest = parseStatusNotes(u.statusNote)[0]
                        if (latest?.body) fields.push({ k: 'Note', v: latest.body })
                      }
                      if (u.waitingParts) fields.push({ k: 'Waiting', v: u.waitingParts })
                      if (u.nextStep) fields.push({ k: 'Next', v: u.nextStep })
                      if (u.tech) fields.push({ k: 'Tech', v: u.tech })
                      return (
                        <button
                          key={u.id}
                          onClick={() => handleClick(u)}
                          className="w-full text-left bg-gray-800/60 border border-pink-900/30 rounded-xl px-3.5 py-3 hover:bg-gray-700/60 active:bg-gray-700 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Wrench size={12} className="text-pink-400 shrink-0" />
                              <span className="text-sm font-bold text-gray-100 font-mono">{u.ro?.roNumber}</span>
                              {veh && <span className="text-xs text-gray-400 truncate">{veh}</span>}
                            </div>
                            <span className="text-xs text-gray-500 shrink-0 flex items-center gap-1">
                              <Clock size={10} />
                              {formatTimeAgo(u.createdAt)}
                            </span>
                          </div>
                          {fields.length > 0 && (
                            <div className="pl-4 space-y-0.5">
                              {fields.map((f, i) => (
                                <p key={i} className="text-xs text-gray-400 truncate">
                                  <span className="text-pink-400/80 font-semibold">{f.k}:</span>{' '}
                                  <span className="text-gray-300">{f.v}</span>
                                </p>
                              ))}
                            </div>
                          )}
                          {u.createdBy && (
                            <p className="text-[10px] text-gray-600 pl-4 mt-1">by {u.createdBy}</p>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── Daily Log Sheet ──────────────────────────────────────────────────────────
function DailyLogSheet({ open, onClose }) {
  const { data: logs, isLoading } = useQuery({
    queryKey: ['production-activity'],
    queryFn: () => productionApi.activity(),
    enabled: open,
    refetchInterval: open ? 30_000 : false,
  })

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-700/60 rounded-t-2xl max-h-[80vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2">
                <ClipboardList size={18} className="text-blue-400" />
                <h2 className="text-base font-bold text-gray-100">Today's Board Updates</h2>
              </div>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {isLoading && (
                <div className="flex justify-center py-8">
                  <Spinner size="lg" />
                </div>
              )}
              {!isLoading && (!logs || logs.length === 0) && (
                <div className="text-center py-10 text-gray-500">
                  <ClipboardList size={32} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No board updates today</p>
                </div>
              )}
              {logs && logs.map((log) => (
                <div
                  key={log.id}
                  className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3.5"
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span className="text-sm font-bold text-gray-100 font-mono">
                      {log.ro?.roNumber}
                    </span>
                    <span className="text-xs text-gray-500 flex items-center gap-1 shrink-0">
                      <Clock size={11} />
                      {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {log.ro && (
                    <p className="text-xs text-gray-500 mb-1.5">
                      {[log.ro.vehicleYear, log.ro.vehicleMake, log.ro.vehicleModel].filter(Boolean).join(' ')}
                    </p>
                  )}
                  <p className="text-sm text-gray-300">{log.message}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── Task Sheet ────────────────────────────────────────────────────────────────
function TaskSheet({ open, onClose, ro }) {
  const queryClient = useQueryClient()
  const [assignTo, setAssignTo] = useState('')
  const [customName, setCustomName] = useState('')
  const [note, setNote] = useState('')
  const [showCustom, setShowCustom] = useState(false)

  const { data: techsData } = useQuery({
    queryKey: ['technicians'],
    queryFn: () => techniciansApi.list(),
    staleTime: 60_000,
  })
  const TECHS = (techsData || []).map((t) => t.name)

  // Reset form when opening a new RO's sheet
  useEffect(() => {
    if (open) { setAssignTo(''); setCustomName(''); setNote(''); setShowCustom(false) }
  }, [open, ro?.id])

  const pendingTasks = ro?.tasks || []
  const effectivePerson = assignTo === '__custom__' ? customName.trim() : assignTo
  const canSave = effectivePerson && note.trim()

  const createMutation = useMutation({
    mutationFn: (data) => tasksApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      setNote('')
      setAssignTo('')
      setCustomName('')
      setShowCustom(false)
      toast.success('Task assigned')
    },
    onError: (err) => toast.error(err.message || 'Failed to assign task'),
  })

  const doneMutation = useMutation({
    mutationFn: (id) => tasksApi.complete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['production'] }),
    onError: (err) => toast.error(err.message || 'Failed'),
  })

  const removeMutation = useMutation({
    mutationFn: (id) => tasksApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['production'] }),
    onError: (err) => toast.error(err.message || 'Failed'),
  })

  const handleAssign = () => {
    if (!canSave || createMutation.isPending) return
    createMutation.mutate({ roId: ro?.id, assignedTo: effectivePerson, note: note.trim() })
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 35 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-700/60 rounded-t-2xl max-h-[88vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/60 shrink-0">
              <div className="flex items-center gap-2">
                <ListTodo size={17} className="text-orange-400" />
                <h2 className="text-base font-bold text-gray-100">Tasks — RO #{ro?.roNumber}</h2>
                {pendingTasks.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 text-xs font-bold border border-orange-500/30">
                    {pendingTasks.length} open
                  </span>
                )}
              </div>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-300 p-1">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Open tasks for this RO */}
              {pendingTasks.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2.5">Open Tasks</p>
                  <div className="space-y-2">
                    {pendingTasks.map((task) => (
                      <div
                        key={task.id}
                        className="bg-orange-950/30 border border-orange-900/40 rounded-xl px-3.5 py-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <User size={10} className="text-orange-400 shrink-0" />
                              <span className="text-xs font-bold text-orange-300">{task.assignedTo}</span>
                            </div>
                            <p className="text-sm text-gray-200 leading-snug">{task.note}</p>
                            <p className="text-[10px] text-gray-600 mt-1.5 flex items-center gap-1">
                              <Clock size={9} />
                              {formatTimeAgo(task.createdAt)}
                              {task.createdBy ? ` · by ${task.createdBy}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            <button
                              onClick={() => doneMutation.mutate(task.id)}
                              disabled={doneMutation.isPending}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                            >
                              <CheckSquare size={11} /> Done
                            </button>
                            <button
                              onClick={() => removeMutation.mutate(task.id)}
                              disabled={removeMutation.isPending}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-800 border border-gray-700 text-gray-500 text-xs font-medium hover:text-red-400 hover:border-red-900 disabled:opacity-50 transition-colors"
                            >
                              <X size={10} /> Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* New task form */}
              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">
                  {pendingTasks.length > 0 ? 'Add Another Task' : 'Assign a Task'}
                </p>

                {/* Person selector */}
                <div className="mb-3">
                  <p className="text-[11px] font-semibold text-gray-500 mb-2">Assign to:</p>
                  <div className="flex flex-wrap gap-2">
                    {TECHS.map((tech) => (
                      <button
                        key={tech}
                        type="button"
                        onClick={() => { setAssignTo(tech); setShowCustom(false) }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                          assignTo === tech
                            ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                            : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-orange-500/40 hover:text-gray-200'
                        }`}
                      >
                        {assignTo === tech && <span className="mr-1">✓</span>}
                        {tech}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => { setShowCustom(true); setAssignTo('__custom__') }}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                        assignTo === '__custom__'
                          ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                          : 'bg-gray-800 border-dashed border-gray-600 text-gray-500 hover:border-orange-500/40 hover:text-gray-200'
                      }`}
                    >
                      + Other
                    </button>
                  </div>
                  <AnimatePresence>
                    {showCustom && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <input
                          autoFocus
                          type="text"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder="Type a name..."
                          className="mt-2 w-full bg-gray-900/60 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-orange-500/60"
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Note */}
                <div>
                  <p className="text-[11px] font-semibold text-gray-500 mb-2">What needs to be done:</p>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAssign() }}
                    rows={3}
                    placeholder="Describe the task..."
                    className="w-full bg-gray-900/60 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-orange-500/60 resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 p-4 border-t border-gray-800/60">
              <button
                onClick={handleAssign}
                disabled={!canSave || createMutation.isPending}
                className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:pointer-events-none text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
              >
                {createMutation.isPending ? <Spinner size="sm" /> : <ListTodo size={15} />}
                Assign Task
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// Parse a running status-note log into discrete entries (newest first).
// Entries are separated by header lines like: [2026-05-21 10:30 AM — gene]
function parseStatusNotes(text) {
  if (!text || !text.trim()) return []
  const headerRe = /^\[([^\]\n]+)\]\s*$/gm
  const matches = [...text.matchAll(headerRe)]
  if (matches.length === 0) {
    return [{ header: null, body: text.trim() }]
  }
  const entries = []
  if (matches[0].index > 0) {
    const prefix = text.slice(0, matches[0].index).trim()
    if (prefix) entries.push({ header: null, body: prefix })
  }
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i][0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length
    const body = text.slice(start, end).trim()
    entries.push({ header: matches[i][1].trim(), body })
  }
  return entries.reverse() // newest at top
}

// Build a header line for a new note: "[May 21, 2026 10:30 AM — gene]"
function buildNoteHeader(username) {
  const now = new Date()
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const who = (username || '').trim()
  return who ? `[${date} ${time} — ${who}]` : `[${date} ${time}]`
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function ProductionBoard({ hbmOnly = false }) {
  useLogHbmView(hbmOnly)
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(0) // -1 prev, 1 next
  const [localEdits, setLocalEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [confirmDeliver, setConfirmDeliver] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [partsOpen, setPartsOpen] = useState(false)
  const [partsActivityOpen, setPartsActivityOpen] = useState(false)
  const [hbmFeedOpen, setHbmFeedOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [newNoteText, setNewNoteText] = useState('')
  const [hbmLastSeen, setHbmLastSeen] = useState(() => {
    try { return localStorage.getItem('hbmFeedLastSeen') || '' } catch { return '' }
  })
  const [editOpen, setEditOpen] = useState(false)
  const [techPickerOpen, setTechPickerOpen] = useState(false)
  const [stagePickerOpen, setStagePickerOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const searchRef = useRef(null)
  const saveTimeout = useRef(null)
  const touchStart = useRef(null) // { x, y }

  const { data: ros, isLoading } = useQuery({
    queryKey: ['production'],
    queryFn: productionApi.list,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  })

  const mutation = useMutation({
    mutationFn: ({ roId, data }) => productionApi.save(roId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      queryClient.invalidateQueries({ queryKey: ['hbm-feed'] })
      setSaving(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    },
    onError: (err) => {
      setSaving(false)
      toast.error(err.message || 'Failed to save')
    },
  })

  // Background poll for HBM activity (only on main board) so the bell badge stays live
  const { data: hbmFeedData } = useQuery({
    queryKey: ['hbm-feed'],
    queryFn: () => productionApi.hbmFeed(30),
    enabled: !hbmOnly,
    refetchInterval: hbmOnly ? false : 20_000,
    refetchOnWindowFocus: true,
  })

  const hbmUnreadCount = useMemo(() => {
    if (hbmOnly || !hbmFeedData?.length) return 0
    if (!hbmLastSeen) return hbmFeedData.length
    const last = new Date(hbmLastSeen).getTime()
    return hbmFeedData.filter((u) => new Date(u.createdAt).getTime() > last).length
  }, [hbmFeedData, hbmLastSeen, hbmOnly])

  const markHbmSeen = useCallback((iso) => {
    setHbmLastSeen(iso)
    try { localStorage.setItem('hbmFeedLastSeen', iso) } catch {}
  }, [])

  const requestSuppMutation = useMutation({
    mutationFn: (roId) => supplementsApi.create(roId, {
      insuranceCompany: currentRO?.insuranceCompany || null,
    }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      toast.success(`Supplement ${data.number} requested`)
    },
    onError: (err) => toast.error(err.message || 'Failed to request supplement'),
  })

  const deliverMutation = useMutation({
    mutationFn: (id) => rosApi.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      setConfirmDeliver(false)
      toast.success('RO marked as delivered')
      // Stay at same index (next RO slides in), or go back if it was the last
      setIndex((prev) => Math.max(0, Math.min(prev, activeROs.length - 2)))
    },
    onError: (err) => {
      toast.error(err.message || 'Failed to mark delivered')
    },
  })

  const allActiveROs = (ros?.filter((r) => !r.isArchived) || [])
    .sort((a, b) => (parseInt(a.roNumber, 10) || 0) - (parseInt(b.roNumber, 10) || 0))
  const activeROs = hbmOnly ? allActiveROs.filter((r) => r.isHBM) : allActiveROs
  const hbmCount  = allActiveROs.filter((r) => r.isHBM).length
  const currentRO = activeROs[index]

  // Reset index to 0 when switching between main and HBM board.
  // Without this, navigating from card #25 on the main board to /board/hbm
  // (which may have fewer than 25 cards) leaves index out of range and the
  // render crashes when ro is undefined → white screen.
  useEffect(() => {
    setIndex(0)
  }, [hbmOnly])

  // Safety net: if activeROs shrinks below the current index for any other
  // reason (e.g. an RO got archived in the background), clamp index in range.
  useEffect(() => {
    if (activeROs.length > 0 && index >= activeROs.length) {
      setIndex(activeROs.length - 1)
    }
  }, [activeROs.length, index])

  // Reset per-RO transient note UI when switching cards
  useEffect(() => {
    setNewNoteText('')
    setNotesOpen(false)
  }, [currentRO?.id])

  // Search results
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return activeROs.filter((r) =>
      r.roNumber?.toLowerCase().includes(q) ||
      r.vehicleMake?.toLowerCase().includes(q) ||
      r.vehicleModel?.toLowerCase().includes(q)
    ).slice(0, 8)
  }, [searchQuery, activeROs])

  // Stage strip: counts per stage in board order, and tap-to-jump (cycles through that stage)
  const liveStages = useStages()
  const stageCounts = useMemo(() => {
    const counts = new Map()
    for (const r of activeROs) {
      const st = (localEdits[r.id]?.productionStage ?? r.productionStage) || 'Unassigned'
      const name = st.toLowerCase() === 'unassigned' ? 'Unassigned' : st
      counts.set(name, (counts.get(name) || 0) + 1)
    }
    const order = ['Unassigned', ...liveStages]
    return [...counts.entries()]
      .sort((a, b) => {
        const ia = order.findIndex((s) => s.toLowerCase() === a[0].toLowerCase())
        const ib = order.findIndex((s) => s.toLowerCase() === b[0].toLowerCase())
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
      })
      .map(([stage, count]) => ({ stage, count, hex: stageTheme(stage).hex }))
  }, [activeROs, localEdits, liveStages])
  const noPartsCount = activeROs.filter((r) => localEdits[r.id]?.noPartsRequired ?? r.noPartsRequired).length

  const isPending = (r) => ((localEdits[r.id]?.approvalStatus !== undefined ? localEdits[r.id].approvalStatus : r.approvalStatus) === 'PENDING') && !r.isTotalLoss
  const pendingApprovalCount = activeROs.filter(isPending).length
  const jumpToPending = () => {
    const n = activeROs.length
    for (let step = 1; step <= n; step++) {
      const i = (index + step) % n
      if (isPending(activeROs[i])) { if (i !== index) saveAndNavigate(i); return }
    }
  }

  const jumpToStage = (stage) => {
    const inStage = (r) => (((localEdits[r.id]?.productionStage ?? r.productionStage) || 'Unassigned').toLowerCase() === stage.toLowerCase())
    const n = activeROs.length
    for (let step = 1; step <= n; step++) {
      const i = (index + step) % n
      if (inStage(activeROs[i])) { if (i !== index) saveAndNavigate(i); return }
    }
  }

  const jumpTo = (ro) => {
    const idx = activeROs.findIndex((r) => r.id === ro.id)
    if (idx !== -1) saveAndNavigate(idx)
    setSearchOpen(false)
    setSearchQuery('')
  }

  // Close search on outside click
  useEffect(() => {
    if (!searchOpen) return
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false)
        setSearchQuery('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [searchOpen])

  // Merge local edits over server data
  const getState = (ro) => {
    const local = localEdits[ro?.id] || {}
    return {
      productionStage: local.productionStage ?? ro?.productionStage ?? 'Unassigned',
      productionStatusNote: local.productionStatusNote ?? ro?.productionStatusNote ?? '',
      productionFinalSupplement: local.productionFinalSupplement ?? ro?.productionFinalSupplement ?? false,
      productionSupplementNote: local.productionSupplementNote ?? ro?.productionSupplementNote ?? '',
      isHBM: local.isHBM ?? ro?.isHBM ?? false,
      isTotalLoss: local.isTotalLoss ?? ro?.isTotalLoss ?? false,
      totalLossReleased: local.totalLossReleased ?? ro?.totalLossReleased ?? false,
      prestorageActive: local.prestorageActive ?? ro?.prestorageActive ?? false,
      assignedTech: local.assignedTech ?? ro?.assignedTech ?? '',
      noPartsRequired: local.noPartsRequired ?? ro?.noPartsRequired ?? false,
      approvalStatus: (local.approvalStatus !== undefined ? local.approvalStatus : ro?.approvalStatus) || null,
    }
  }

  // Debounced auto-save
  const scheduleSave = useCallback((roId, data) => {
    if (saveTimeout.current) clearTimeout(saveTimeout.current)
    setSaving(true)
    setSaved(false)
    saveTimeout.current = setTimeout(() => {
      mutation.mutate({ roId, data })
    }, 1200)
  }, [mutation])

  const updateField = (field, value) => {
    if (!currentRO) return
    const roId = currentRO.id
    const merged = { ...getState(currentRO), ...localEdits[currentRO.id], [field]: value }
    setLocalEdits((prev) => ({ ...prev, [roId]: merged }))
    scheduleSave(roId, merged)
  }

  // Flush pending save before navigating
  const saveAndNavigate = (newIndex) => {
    if (saveTimeout.current) {
      clearTimeout(saveTimeout.current)
      if (currentRO) {
        const state = { ...getState(currentRO), ...localEdits[currentRO.id] }
        mutation.mutate({ roId: currentRO.id, data: state })
      }
    }
    setDirection(newIndex > index ? 1 : -1)
    setIndex(newIndex)
  }

  const goPrev = () => { if (index > 0) { setTechPickerOpen(false); setStagePickerOpen(false); saveAndNavigate(index - 1) } }
  const goNext = () => { if (index < activeROs.length - 1) { setTechPickerOpen(false); setStagePickerOpen(false); saveAndNavigate(index + 1) } }

  // Keyboard arrow keys — stable ref so listener is added once (not torn down on every keystroke)
  const navRef = useRef({})
  navRef.current = { goPrev, goNext, logOpen, partsOpen, partsActivityOpen, searchOpen, taskOpen }
  useEffect(() => {
    const onKey = (e) => {
      if (navRef.current.logOpen || navRef.current.partsOpen || navRef.current.partsActivityOpen || navRef.current.searchOpen || navRef.current.taskOpen) return
      if (e.key === 'ArrowLeft') navRef.current.goPrev()
      if (e.key === 'ArrowRight') navRef.current.goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Touch swipe — horizontal only (won't conflict with vertical scroll)
  const handleTouchStart = (e) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
  }
  const handleTouchEnd = (e) => {
    if (!touchStart.current) return
    const dx = e.changedTouches[0].clientX - touchStart.current.x
    const dy = e.changedTouches[0].clientY - touchStart.current.y
    touchStart.current = null
    // Only trigger if horizontal movement is dominant and > 55px
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) goNext()
      else goPrev()
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    )
  }

  if (activeROs.length === 0) {
    return (
      <div className="px-4 py-8">
        <EmptyState
          icon={Car}
          title={hbmOnly ? 'No HBM vehicles' : 'No active ROs'}
          description={hbmOnly ? 'No vehicles are currently flagged for HBM' : 'All repair orders are archived or none exist yet'}
        />
      </div>
    )
  }

  // Defensive: if the index-clamp effect hasn't yet re-run after a filter
  // change, show a spinner for one frame rather than crashing on undefined.
  if (!currentRO) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    )
  }

  const ro = currentRO
  const state = getState(ro)
  const stageHex = stageTheme(state.productionStage).hex
  const pendingApproval = !state.isTotalLoss && state.approvalStatus === 'PENDING'

  return (
    // pb accounts for the global fixed BottomNav (~64px) + iOS home indicator
    // so the Mark Delivered button isn't hidden underneath it
    <div
      className="flex flex-col h-full overflow-hidden"
      style={{ paddingBottom: 'calc(64px + env(safe-area-inset-bottom))' }}
    >
      {/* Top bar: counter + search + save status + log button */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-950 border-b border-gray-800/60 shrink-0 sm:px-6 gap-2">
        <div className="flex items-center gap-2 shrink-0">
          {hbmOnly && (
            <button
              onClick={() => navigate('/board')}
              className="flex items-center gap-1 text-xs text-pink-400 hover:text-pink-300 font-semibold"
            >
              <ChevronLeft size={14} /> Board
            </button>
          )}
          <span className="text-sm font-medium text-gray-400">
            {hbmOnly && <span className="text-pink-400 font-bold mr-1.5">HBM</span>}
            {index + 1} <span className="text-gray-600">of</span> {activeROs.length}
          </span>
        </div>

        {/* Search */}
        <div ref={searchRef} className="relative flex-1 max-w-[200px]">
          {searchOpen ? (
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && (setSearchOpen(false), setSearchQuery(''))}
              placeholder="RO #, make, model…"
              className="w-full bg-gray-800 border border-gray-600 rounded-lg px-2.5 py-1 text-xs text-gray-100 placeholder-gray-500 outline-none focus:border-blue-500"
            />
          ) : (
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-200 px-2 py-1 rounded-lg bg-gray-800/60 border border-gray-700/50 transition-colors"
            >
              <Search size={13} />
              Jump to RO
            </button>
          )}

          {/* Dropdown results */}
          <AnimatePresence>
            {searchOpen && searchResults.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute top-full left-0 right-0 mt-1 bg-gray-800 border border-gray-700 rounded-xl shadow-xl z-50 overflow-hidden"
              >
                {searchResults.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => jumpTo(r)}
                    className="w-full text-left px-3 py-2 hover:bg-gray-700 transition-colors border-b border-gray-700/50 last:border-0"
                  >
                    <span className="inline-block w-2 h-2 rounded-full mr-2 align-middle" style={{ background: stageTheme(r.productionStage).hex }} />
                    <span className="text-sm font-bold text-gray-100 font-mono">{r.roNumber}</span>
                    <span className="text-xs text-gray-400 ml-2">
                      {[r.vehicleYear, r.vehicleMake, r.vehicleModel].filter(Boolean).join(' ')}
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            {saving && <><Spinner size="sm" /><span>Saving…</span></>}
            {!saving && saved && <><Check size={13} className="text-emerald-400" /><span className="text-emerald-400">Saved</span></>}
          </div>
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white px-2 py-1 rounded-lg bg-gray-800/60 border border-gray-700/50 transition-colors"
            title="Towne Parts home"
          >
            <Car size={13} />
            Home
          </button>
          {!hbmOnly && (
            <button
              onClick={() => navigate('/board/hbm')}
              className="flex items-center gap-1.5 text-xs text-pink-400 hover:text-pink-300 px-2 py-1 rounded-lg bg-pink-950/40 border border-pink-900/50 transition-colors"
              title="HBM board — vehicles assigned to our sister shop"
            >
              <Wrench size={13} />
              HBM{hbmCount > 0 ? ` (${hbmCount})` : ''}
            </button>
          )}
          {!hbmOnly && <HbmViewsButton />}
          {!hbmOnly && (
            <button
              onClick={() => setHbmFeedOpen(true)}
              className="relative flex items-center gap-1.5 text-xs text-pink-300 hover:text-pink-200 px-2 py-1 rounded-lg bg-pink-950/40 border border-pink-900/50 transition-colors"
              title="HBM board activity feed"
            >
              <Bell size={13} />
              {hbmUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-pink-500 text-[10px] font-bold text-white flex items-center justify-center shadow-lg shadow-pink-900/50 ring-2 ring-gray-950">
                  {hbmUnreadCount > 99 ? '99+' : hbmUnreadCount}
                </span>
              )}
            </button>
          )}
          <button
            onClick={() => navigate('/board/log')}
            className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 px-2 py-1 rounded-lg bg-purple-950/40 border border-purple-900/50 transition-colors"
            title="Daily status log — live updates"
          >
            <Activity size={13} />
            Status
          </button>
        </div>
      </div>

      {/* Stage strip — how many cars are in each stage; tap to jump (tap again for the next one) */}
      {(stageCounts.length > 0 || pendingApprovalCount > 0) && (
        <div className="flex items-center gap-1.5 px-4 py-2 bg-gray-950/80 border-b border-gray-800/60 overflow-x-auto shrink-0 sm:px-6 [scrollbar-width:none]">
          {stageCounts.map(({ stage, count, hex }) => {
            const here = (getState(currentRO).productionStage || 'Unassigned') === stage
            return (
              <button
                key={stage}
                onClick={() => jumpToStage(stage)}
                className={`shrink-0 inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${STAGE_COLORS[stage]} ${here ? 'brightness-125 scale-105' : 'opacity-75 hover:opacity-100'}`}
                style={here ? { boxShadow: `0 0 12px -2px ${hex}` } : undefined}
              >
                <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center" style={{ background: hex }}>{count}</span>
                {stage}
              </button>
            )
          })}
          {pendingApprovalCount > 0 && (
            <button onClick={jumpToPending}
              className="shrink-0 approval-flash inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-lime-100">
              ⏳ {pendingApprovalCount} Pending Approval
            </button>
          )}
          {noPartsCount > 0 && (
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/50">
              <PackageX size={11} /> {noPartsCount} No Parts
            </span>
          )}
        </div>
      )}

      {/* Swipeable card area */}
      <div
        className="flex-1 overflow-y-auto px-4 py-4 sm:px-6"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Centered container — constrains width on large screens */}
        <div className="mx-auto w-full max-w-2xl">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={ro.id}
            custom={direction}
            initial={{ opacity: 0, x: direction * 60 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -direction * 60 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            {/* ── RO Card 3.0 — Hero design ────────────────────────────── */}
            <div className={`relative rounded-2xl overflow-hidden border ${
              state.prestorageActive ? 'border-orange-500/70 shadow-[0_0_24px_-4px_rgba(251,146,60,0.4)]' :
              state.isTotalLoss && state.totalLossReleased ? 'border-emerald-500/70 shadow-[0_0_24px_-4px_rgba(16,185,129,0.4)]' :
              state.isTotalLoss ? 'border-purple-500/70 shadow-[0_0_24px_-4px_rgba(168,85,247,0.5)]' :
              state.isHBM ? 'border-pink-500/70 shadow-[0_0_24px_-4px_rgba(244,114,182,0.45)]' :
              ro.isBmw ? 'border-blue-500/60 shadow-[0_0_20px_-6px_rgba(59,130,246,0.4)]' :
              ''
            } bg-gradient-to-b ${cardBg(effectivePartsStatus(ro, state.noPartsRequired), state.isTotalLoss, state.totalLossReleased, state.prestorageActive, state.isHBM, ro.isBmw)} shadow-2xl shadow-black/40 mb-4`}
              style={(state.prestorageActive || state.isTotalLoss || state.isHBM || ro.isBmw) ? undefined : {
                borderColor: stageHex + '80',
                boxShadow: `0 0 26px -8px ${stageHex}99, 0 25px 50px -12px rgba(0,0,0,.4)`,
              }}>

              {/* Stage color rail — the card's stage at a glance */}
              {!state.isTotalLoss && (
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 z-10 ${pendingApproval ? 'approval-rail' : ''}`} style={{ background: `linear-gradient(180deg, ${stageHex}, ${stageHex}66)`, boxShadow: `0 0 12px ${stageHex}aa` }} />
              )}

              {/* Top status accent stripe — sets the visual identity instantly */}
              <div className={`h-1.5 bg-gradient-to-r ${statusStripe(effectivePartsStatus(ro, state.noPartsRequired), state.isTotalLoss, state.totalLossReleased, state.prestorageActive, state.isHBM, ro.isBmw)} shadow-lg`} />

              {/* Approval stage — flashing "Pending Approval" bar */}
              {pendingApproval && (
                <div className="approval-flash border-b border-lime-400/30 pl-5 pr-2 py-1.5 flex items-center gap-2">
                  <span className="text-sm leading-none">⏳</span>
                  <span className="text-xs font-black uppercase tracking-[0.2em] text-lime-200">Pending Approval</span>
                  {!hbmOnly && (
                    <button
                      onClick={() => updateField('approvalStatus', 'APPROVED')}
                      className="ml-auto flex items-center gap-1 h-7 px-3 rounded-lg text-xs font-black uppercase tracking-wide bg-emerald-500 hover:bg-emerald-400 text-white shadow-lg shadow-emerald-900/50"
                    >
                      <Check size={13} /> Approved
                    </button>
                  )}
                </div>
              )}

              {/* Pre-Storage accruing banner */}
              {state.prestorageActive && (
                <div className="bg-orange-500/10 border-b border-orange-500/20 px-4 py-1.5 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse shrink-0" />
                  <span className="text-xs font-black uppercase tracking-widest text-orange-300">Pre-Storage Accruing</span>
                  {ro.prestorageStartDate && (
                    <span className="text-[10px] text-orange-500">
                      Since {new Date(ro.prestorageStartDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  )}
                  <button
                    onClick={() => updateField('prestorageActive', false)}
                    className="ml-auto flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-500/40 text-orange-300 hover:bg-orange-500/30 hover:text-orange-200 transition-colors"
                  >
                    <X size={10} /> Satisfied / Waived
                  </button>
                </div>
              )}

              {/* Subtle radial glow accent in top-right (nearly invisible but adds depth) */}
              <div className="absolute top-0 right-0 w-40 h-40 bg-white/[0.02] rounded-full blur-3xl pointer-events-none" />

              <div className="relative px-4 pt-3 pb-3">

                {/* ── HERO ROW: RO#/status block + typography insurance ── */}
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="min-w-0 flex-1">
                    {/* Microcopy label row — RO + flags */}
                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                      <span className="text-[9px] font-black uppercase tracking-[0.18em] text-gray-500">RO</span>
                      {ro.isBmw && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-blue-500/30 to-sky-500/30 border border-blue-400/60 text-blue-200 shadow-md shadow-blue-500/30 ring-1 ring-blue-400/20">
                          <Shield size={10} className="drop-shadow-[0_0_3px_rgba(96,165,250,0.8)]" /> BMW
                        </span>
                      )}
                      {state.approvalStatus === 'APPROVED' && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-emerald-500/40 to-green-500/40 border border-emerald-400/70 text-emerald-100 shadow-lg shadow-emerald-500/40 ring-1 ring-emerald-400/30"
                          title={ro.approvedAt ? `Approved ${new Date(ro.approvedAt).toLocaleString()}${ro.approvedBy ? ' by ' + ro.approvedBy : ''}` : 'Approved'}>
                          <CheckCircle2 size={10} /> Approved{ro.approvedAt ? ` ${new Date(ro.approvedAt).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })}` : ''}
                        </span>
                      )}
                      {state.noPartsRequired && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-violet-500/40 to-purple-500/40 border border-violet-400/70 text-violet-100 shadow-lg shadow-violet-500/40 ring-1 ring-violet-400/30">
                          <PackageX size={10} className="drop-shadow-[0_0_3px_rgba(167,139,250,0.9)]" /> No Parts
                        </span>
                      )}
                      {state.isHBM && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-pink-500/35 to-fuchsia-500/35 border border-pink-400/70 text-pink-100 shadow-lg shadow-pink-500/40 ring-1 ring-pink-400/30">
                          <Wrench size={10} className="drop-shadow-[0_0_3px_rgba(244,114,182,0.9)]" /> HBM
                        </span>
                      )}
                      {state.isTotalLoss && (
                        <span className={`flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border shadow-lg ring-1 ${
                          state.totalLossReleased
                            ? 'bg-gradient-to-r from-emerald-500/35 to-teal-500/35 border-emerald-400/70 text-emerald-100 shadow-emerald-500/40 ring-emerald-400/30'
                            : 'bg-gradient-to-r from-purple-500/35 to-fuchsia-500/35 border-purple-400/70 text-purple-100 shadow-purple-500/40 ring-purple-400/30'
                        }`}>
                          <AlertTriangle size={10} className="drop-shadow-[0_0_3px_rgba(168,85,247,0.9)]" /> Total Loss{state.totalLossReleased ? ' · Released' : ''}
                        </span>
                      )}
                      {state.prestorageActive && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-orange-500/35 to-amber-500/35 border border-orange-400/70 text-orange-100 shadow-lg shadow-orange-500/40 ring-1 ring-orange-400/30">
                          <Warehouse size={10} className="drop-shadow-[0_0_3px_rgba(251,146,60,0.9)]" /> Pre-Storage
                        </span>
                      )}
                      {state.productionFinalSupplement && (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-500/30 to-yellow-500/30 border border-amber-400/60 text-amber-100 shadow-md shadow-amber-500/30 ring-1 ring-amber-400/20 flex items-center gap-1">
                          <FileText size={10} className="drop-shadow-[0_0_3px_rgba(251,191,36,0.8)]" /> Final Supp
                        </span>
                      )}
                      {/* Supplement pending — no prestorage yet */}
                      {!state.prestorageActive && ro.supplements?.some(s => s.status === 'REQUESTED') && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-yellow-500/30 to-amber-500/30 border border-yellow-400/60 text-yellow-100 shadow-md shadow-yellow-500/30 ring-1 ring-yellow-400/20">
                          <FilePlus size={10} className="drop-shadow-[0_0_3px_rgba(250,204,21,0.8)]" /> Supp Pending
                        </span>
                      )}
                    </div>

                    {/* RO# + status pulse on the SAME baseline — saves a row */}
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <h2 className="text-2xl font-black text-white font-mono tracking-tight leading-none">
                        {ro.roNumber}
                      </h2>
                      <StatusPulse status={effectivePartsStatus(ro, state.noPartsRequired)} />
                    </div>
                  </div>

                  {/* Insurance + pre-storage info — top-right */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {ro.insuranceCompany && <InsuranceText name={ro.insuranceCompany} />}
                    <PrestorageIndicator ro={ro} />
                  </div>
                </div>

                {/* ── VEHICLE LINE (with VIN inline-tail) ── */}
                <div className="mb-2.5">
                  <p className="text-[15px] font-bold text-gray-50 leading-tight truncate">
                    {[ro.vehicleYear, ro.vehicleMake, ro.vehicleModel].filter(Boolean).join(' ') || '—'}
                    {ro.vehicleColor && <span className="text-gray-400 font-medium"> · {ro.vehicleColor}</span>}
                  </p>
                  {ro.vin && (
                    <p className="text-[10px] font-mono text-gray-600 mt-0.5 truncate tracking-wide">
                      <span className="text-gray-700 font-bold">VIN</span> {ro.vin}
                    </p>
                  )}
                </div>

                {/* ── DENSE IDENTITY GRID — icon-prefixed, no label rows ── */}
                {(ro.ownerName || ro.ownerPhone || ro.insuranceCompany || ro.claimNumber) && (
                  <div className="grid grid-cols-2 gap-3 pb-2.5 border-b border-gray-700/40">
                    {/* CUSTOMER */}
                    <div className="min-w-0 flex items-start gap-1.5">
                      <User size={11} className="text-gray-600 mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-gray-100 truncate leading-tight">
                          {ro.ownerName || <span className="text-gray-600">—</span>}
                        </p>
                        {ro.ownerPhone && (
                          <a
                            href={`tel:${ro.ownerPhone}`}
                            className="text-[11px] text-blue-400 font-mono hover:text-blue-300 transition-colors truncate block leading-tight"
                          >
                            {ro.ownerPhone}
                          </a>
                        )}
                      </div>
                    </div>

                    {/* INSURANCE */}
                    <div className="min-w-0 flex items-start gap-1.5">
                      <Shield size={11} className="text-gray-600 mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-gray-100 truncate leading-tight">
                          {ro.insuranceCompany || <span className="text-gray-600">—</span>}
                        </p>
                        {ro.claimNumber && (
                          <p className="text-[11px] text-gray-500 font-mono truncate leading-tight">#{ro.claimNumber}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* ── ACTION BAR: stage pill · tech pill · timestamp · edit ── */}
                <div className="flex items-center gap-2 pt-2.5 flex-wrap">
                  {/* Stage chip (NEW — replaces standalone Stage card) */}
                  {!state.isTotalLoss && (() => {
                    const stage = state.productionStage || 'Unassigned'
                    const stageColor = STAGE_COLORS[stage] || 'bg-gray-700/50 text-gray-400'
                    return (
                      <button
                        onClick={() => {
                          setStagePickerOpen((v) => !v)
                          setTechPickerOpen(false)
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${stageColor} border-transparent hover:brightness-125`}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: stageHex, boxShadow: `0 0 6px ${stageHex}` }} />
                        {stage}
                        <ChevronDown size={10} className={`transition-transform duration-200 ${stagePickerOpen ? 'rotate-180' : ''}`} />
                      </button>
                    )
                  })()}

                  {/* Tech chip */}
                  <button
                    onClick={() => {
                      setTechPickerOpen((v) => !v)
                      setStagePickerOpen(false)
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      state.assignedTech
                        ? 'bg-blue-500/20 border-blue-500/50 text-blue-200 shadow-sm shadow-blue-500/20'
                        : 'bg-gray-800/60 border-gray-700 border-dashed text-gray-500 hover:text-gray-300 hover:border-blue-500/40'
                    }`}
                  >
                    <Wrench size={10} />
                    {state.assignedTech || 'Assign Tech'}
                    <ChevronDown size={10} className={`transition-transform duration-200 ${techPickerOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {ro.productionUpdatedAt && (
                    <span className="text-[10px] text-gray-600 flex items-center gap-1">
                      <Clock size={9} />
                      {formatTimeAgo(ro.productionUpdatedAt)}
                    </span>
                  )}

                  {/* Task button */}
                  <button
                    onClick={() => setTaskOpen(true)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      (ro.tasks?.length || 0) > 0
                        ? 'bg-orange-500/20 border-orange-500/50 text-orange-300 shadow-sm shadow-orange-900/30'
                        : 'bg-gray-800/60 border-gray-700 border-dashed text-gray-500 hover:text-orange-300 hover:border-orange-500/40'
                    }`}
                  >
                    <ListTodo size={10} />
                    {(ro.tasks?.length || 0) > 0
                      ? `${ro.tasks.length} Task${ro.tasks.length !== 1 ? 's' : ''}`
                      : 'Task'}
                  </button>

                  {/* Approval flag: off → Pending (flashes) → Approved (stays) */}
                  {!state.isTotalLoss && (
                    <button
                      onClick={() => {
                        if (!state.approvalStatus) updateField('approvalStatus', 'PENDING')
                        else if (state.approvalStatus === 'PENDING') updateField('approvalStatus', 'APPROVED')
                        else if (window.confirm(`Clear the Approved flag on RO #${ro.roNumber}?`)) updateField('approvalStatus', null)
                      }}
                      title={!state.approvalStatus ? 'Mark pending insurance approval' : state.approvalStatus === 'PENDING' ? 'Mark approved' : 'Clear the approved flag'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                        state.approvalStatus === 'APPROVED' ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : state.approvalStatus === 'PENDING' ? 'approval-flash border-lime-400/60 text-lime-100'
                        : 'bg-gray-800/60 border-gray-700 border-dashed text-gray-500 hover:text-lime-300 hover:border-lime-500/50'
                      }`}
                    >
                      {state.approvalStatus === 'APPROVED' ? <><CheckCircle2 size={10} /> Approved</>
                        : state.approvalStatus === 'PENDING' ? <>⏳ Pending</>
                        : <>⏳ Approval</>}
                    </button>
                  )}

                  {/* No Parts flag */}
                  <button
                    onClick={() => updateField('noPartsRequired', !state.noPartsRequired)}
                    title={state.noPartsRequired ? 'Remove the No Parts flag' : 'Flag this RO as needing no parts'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      state.noPartsRequired
                        ? 'bg-violet-500/25 border-violet-400/70 text-violet-100 shadow-sm shadow-violet-500/40'
                        : 'bg-gray-800/60 border-gray-700 border-dashed text-gray-500 hover:text-violet-300 hover:border-violet-500/50'
                    }`}
                  >
                    <PackageX size={10} />
                    {state.noPartsRequired ? 'No Parts ✓' : 'No Parts'}
                  </button>

                  <button
                    onClick={() => setEditOpen(true)}
                    className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-blue-300 transition-colors"
                  >
                    <Pencil size={10} /> Edit
                  </button>
                </div>

                {/* Stage picker — inline accordion */}
                <AnimatePresence>
                  {stagePickerOpen && !state.isTotalLoss && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-3 pb-0.5">
                        <StageBubbles
                          value={state.productionStage}
                          onChange={(val) => { updateField('productionStage', val); setStagePickerOpen(false) }}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Tech picker — inline accordion */}
                <AnimatePresence>
                  {techPickerOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-3 pb-0.5">
                        <TechBubbles
                          value={state.assignedTech}
                          onChange={(val) => { updateField('assignedTech', val); setTechPickerOpen(false) }}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* ── PARTS PROGRESS HERO BLOCK — full-width footer ── */}
              {!state.noPartsRequired && ro.parts && ro.parts.length > 0 && (() => {
                const received = ro.parts.filter((p) => p.isReceived).length
                const total = ro.parts.length
                const pct = total > 0 ? Math.round((received / total) * 100) : 0
                const barColor =
                  pct === 100 ? 'from-emerald-500 to-teal-400' :
                  pct >= 50  ? 'from-amber-500 to-yellow-400' :
                  pct > 0    ? 'from-orange-500 to-red-400' :
                              'from-red-500 to-rose-400'
                const pctColor =
                  pct === 100 ? 'text-emerald-300' :
                  pct >= 50  ? 'text-amber-300' :
                              'text-red-300'
                return (
                  <button
                    onClick={() => setPartsOpen(true)}
                    className="w-full text-left bg-black/30 border-t border-gray-700/40 px-4 py-3 hover:bg-black/40 active:bg-black/50 transition-colors group"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <Package size={11} className="text-gray-400" />
                        <span className="text-[9px] font-black uppercase tracking-[0.18em] text-gray-400">Parts</span>
                      </div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-black text-white tabular-nums leading-none tracking-tight">{received}</span>
                        <span className="text-sm font-semibold text-gray-500 leading-none tabular-nums">/ {total}</span>
                        <span className={`ml-1.5 text-[10px] font-black tabular-nums tracking-wider ${pctColor}`}>{pct}%</span>
                      </div>
                    </div>

                    {/* Animated progress bar */}
                    <div className="h-1.5 bg-gray-800/80 rounded-full overflow-hidden ring-1 ring-inset ring-black/40">
                      <motion.div
                        key={`${ro.id}-${pct}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full bg-gradient-to-r ${barColor} shadow-[0_0_8px_currentColor]`}
                      />
                    </div>

                    {/* Parts ETA — when the missing parts are due */}
                    {(() => {
                      const eta = partsEta(ro.parts)
                      if (!eta) return null
                      const cls = eta.tone === 'red' ? 'bg-red-500/15 border-red-500/40 text-red-300'
                        : eta.tone === 'amber' ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : eta.tone === 'ok' ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                        : 'bg-gray-800 border-gray-700 text-gray-400'
                      return (
                        <div className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${cls}`}>
                          <Clock size={11} /> ETA · {eta.label}
                        </div>
                      )
                    })()}

                    {/* Finish tags below the bar */}
                    <FinishTags parts={ro.parts} />
                  </button>
                )
              })()}
            </div>

            <AnimatePresence>
              {!state.isTotalLoss && (
                <motion.div
                  key="normal-controls"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  {/* Status notes — running dated log */}
                  {(() => {
                    const entries = parseStatusNotes(state.productionStatusNote)
                    const addNote = () => {
                      const text = newNoteText.trim()
                      if (!text) return
                      const header = buildNoteHeader(user?.username)
                      const existing = (state.productionStatusNote || '').trim()
                      const next = existing
                        ? `${existing}\n\n${header}\n${text}`
                        : `${header}\n${text}`
                      updateField('productionStatusNote', next)
                      setNewNoteText('')
                      setNotesOpen(true)
                    }
                    return (
                      <div className="bg-gray-800/60 border border-gray-700/50 rounded-2xl p-3 mb-2">
                        {/* Header / dropdown toggle */}
                        <button
                          type="button"
                          onClick={() => setNotesOpen((o) => !o)}
                          className="w-full flex items-center justify-between gap-2 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <FileText size={14} className="text-blue-400" />
                            <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                              Read Notes
                            </span>
                            <span className="text-[10px] font-bold text-gray-500 bg-gray-900/60 border border-gray-700/50 px-1.5 py-0.5 rounded-full">
                              {entries.length}
                            </span>
                          </div>
                          <ChevronDown
                            size={16}
                            className={`text-gray-500 transition-transform duration-200 ${notesOpen ? 'rotate-180' : ''}`}
                          />
                        </button>

                        {/* Collapsible history */}
                        <AnimatePresence initial={false}>
                          {notesOpen && (
                            <motion.div
                              key="notes-history"
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1">
                                {entries.length === 0 && (
                                  <p className="text-xs text-gray-500 italic py-2">No notes yet. Add the first one below.</p>
                                )}
                                {entries.map((e, i) => (
                                  <div
                                    key={i}
                                    className="bg-gray-900/60 border border-gray-700/40 rounded-xl px-3 py-2"
                                  >
                                    {e.header && (
                                      <p className="text-[10px] font-bold text-blue-400/80 uppercase tracking-wider mb-1">
                                        {e.header}
                                      </p>
                                    )}
                                    <p className="text-xs text-gray-200 whitespace-pre-wrap break-words">
                                      {e.body}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Add new note */}
                        <div className="mt-3 pt-3 border-t border-gray-700/40">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">
                            Add a new note
                          </label>
                          <Textarea
                            value={newNoteText}
                            onChange={(e) => setNewNoteText(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                e.preventDefault()
                                addNote()
                              }
                            }}
                            rows={2}
                            placeholder="Type a note — gets stamped with your name and time…"
                            className="bg-gray-900/60"
                          />
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <span className="text-[10px] text-gray-600">
                              {newNoteText.trim() ? 'Stamps with your name + time on add' : 'Ctrl/⌘+Enter to add'}
                            </span>
                            <button
                              type="button"
                              onClick={addNote}
                              disabled={!newNoteText.trim()}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
                            >
                              Add Note
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  {/* Final supplement toggle */}
                  <div className="bg-gray-800/60 border border-gray-700/50 rounded-2xl p-3 mb-2">
                    <div className="flex items-center justify-between gap-3 mb-0">
                      <label className="flex items-center gap-3 cursor-pointer flex-1">
                        <div
                          onClick={() => updateField('productionFinalSupplement', !state.productionFinalSupplement)}
                          className={`w-12 h-6 rounded-full transition-colors duration-200 relative flex items-center shrink-0 ${
                            state.productionFinalSupplement ? 'bg-amber-500' : 'bg-gray-700'
                          }`}
                        >
                          <motion.div
                            animate={{ x: state.productionFinalSupplement ? 24 : 2 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                            className="w-5 h-5 bg-white rounded-full shadow-md absolute"
                          />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-gray-200">Final Supplement</p>
                          <p className="text-xs text-gray-500">Toggle if this RO has a final supplement pending</p>
                        </div>
                      </label>

                      {/* One-tap supplement request */}
                      <button
                        onClick={() => requestSuppMutation.mutate(ro.id)}
                        disabled={requestSuppMutation.isPending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold hover:bg-amber-500/25 disabled:opacity-50 transition-colors shrink-0"
                      >
                        <FilePlus size={12} />
                        Request
                        {ro.supplements?.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/30 text-[9px] font-black text-amber-200 leading-none">
                            {ro.supplements.length}
                          </span>
                        )}
                      </button>
                    </div>

                    <AnimatePresence>
                      {state.productionFinalSupplement && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-3 overflow-hidden"
                        >
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Quick Notes</p>
                          <SupplementBubbles
                            value={state.productionSupplementNote}
                            onChange={(val) => updateField('productionSupplementNote', val)}
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Total Loss toggle — always visible */}
            <div className={`border rounded-2xl p-3 mb-2 transition-colors duration-300 ${
              state.isTotalLoss
                ? 'bg-purple-950/60 border-purple-500/60'
                : 'bg-gray-800/60 border-gray-700/50'
            }`}>
              <label className="flex items-center gap-3 cursor-pointer">
                <div
                  onClick={() => updateField('isTotalLoss', !state.isTotalLoss)}
                  className={`w-12 h-6 rounded-full transition-colors duration-200 relative flex items-center shrink-0 ${
                    state.isTotalLoss ? 'bg-purple-500' : 'bg-gray-700'
                  }`}
                >
                  <motion.div
                    animate={{ x: state.isTotalLoss ? 24 : 2 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    className="w-5 h-5 bg-white rounded-full shadow-md absolute"
                  />
                </div>
                <div>
                  <p className={`text-sm font-semibold flex items-center gap-1.5 ${state.isTotalLoss ? 'text-purple-300' : 'text-gray-200'}`}>
                    <AlertTriangle size={14} />
                    Total Loss
                  </p>
                  <p className="text-xs text-gray-500">Flags this vehicle as a total loss</p>
                </div>
              </label>

              <AnimatePresence>
                {state.isTotalLoss && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden mt-4"
                  >
                    <TotalsJobBadge jobId={ro.totalLossJobId} />

                    <p className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3 mt-5">Released to Insurance?</p>
                    <div className="flex gap-3">
                      <button
                        onClick={() => updateField('totalLossReleased', true)}
                        className={`flex-1 py-5 rounded-xl font-black text-2xl tracking-tight transition-all duration-200 border-2 ${
                          state.totalLossReleased
                            ? 'bg-emerald-500 border-emerald-400 text-white shadow-lg shadow-emerald-900/40'
                            : 'bg-gray-800/60 border-gray-600/50 text-gray-400 hover:border-emerald-500/50 hover:text-emerald-400'
                        }`}
                      >
                        YES
                      </button>
                      <button
                        onClick={() => updateField('totalLossReleased', false)}
                        className={`flex-1 py-5 rounded-xl font-black text-2xl tracking-tight transition-all duration-200 border-2 ${
                          !state.totalLossReleased
                            ? 'bg-red-600 border-red-500 text-white shadow-lg shadow-red-900/40'
                            : 'bg-gray-800/60 border-gray-600/50 text-gray-400 hover:border-red-500/50 hover:text-red-400'
                        }`}
                      >
                        NO
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* HBM flag toggle */}
            <div className={`border rounded-2xl p-3 mb-2 transition-colors duration-300 ${
              state.isHBM ? 'bg-pink-950/60 border-pink-500/60' : 'bg-gray-800/60 border-gray-700/50'
            }`}>
              <label className="flex items-center gap-3 cursor-pointer">
                <div
                  onClick={() => updateField('isHBM', !state.isHBM)}
                  className={`w-12 h-6 rounded-full transition-colors duration-200 relative flex items-center shrink-0 ${
                    state.isHBM ? 'bg-pink-500' : 'bg-gray-700'
                  }`}
                >
                  <motion.div
                    animate={{ x: state.isHBM ? 24 : 2 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    className="w-5 h-5 bg-white rounded-full shadow-md absolute"
                  />
                </div>
                <div>
                  <p className={`text-sm font-semibold flex items-center gap-1.5 ${state.isHBM ? 'text-pink-300' : 'text-gray-200'}`}>
                    <Wrench size={14} /> HBM
                  </p>
                  <p className="text-xs text-gray-500">Flag this vehicle as assigned to HBM (sister shop) — appears on the HBM board</p>
                </div>
              </label>
            </div>

          </motion.div>
        </AnimatePresence>
        </div> {/* end max-w-2xl container */}
      </div>

      {/* Prev / Next / Delivered navigation */}
      <div className="shrink-0 bg-gray-950 border-t border-gray-800/60 px-4 pt-3 pb-safe sm:px-6">
        <div className="mx-auto w-full max-w-2xl space-y-2">
          {/* Prev + Next */}
          <div className="flex gap-3">
            <button
              onClick={goPrev}
              disabled={index === 0}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-gray-800 border border-gray-700 text-gray-300 font-semibold text-sm disabled:opacity-30 disabled:pointer-events-none active:bg-gray-700 transition-colors"
            >
              <ChevronLeft size={20} />
              Prev
            </button>
            <button
              onClick={goNext}
              disabled={index >= activeROs.length - 1}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 border border-blue-500 text-white font-semibold text-sm disabled:opacity-30 disabled:pointer-events-none active:bg-blue-700 transition-colors"
            >
              Next
              <ChevronRight size={20} />
            </button>
          </div>

          {/* Delivered button / confirm */}
          <AnimatePresence mode="wait">
            {!confirmDeliver ? (
              <motion.button
                key="deliver-btn"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setConfirmDeliver(true)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600/20 border border-emerald-600/40 text-emerald-400 font-semibold text-sm hover:bg-emerald-600/30 active:bg-emerald-600/40 transition-colors"
              >
                <Truck size={16} />
                Mark as Delivered
              </motion.button>
            ) : (
              <motion.div
                key="deliver-confirm"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                className="flex gap-2 items-center bg-emerald-950/60 border border-emerald-700/50 rounded-xl px-3 py-2"
              >
                <p className="flex-1 text-xs text-emerald-300 font-medium">
                  Deliver RO #{ro.roNumber}? This removes it from the board.
                </p>
                <button
                  onClick={() => setConfirmDeliver(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-700 text-gray-300 text-xs font-semibold hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => deliverMutation.mutate(ro.id)}
                  disabled={deliverMutation.isPending}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-50 transition-colors flex items-center gap-1"
                >
                  {deliverMutation.isPending ? <Spinner size="sm" /> : <Truck size={12} />}
                  Confirm
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Daily log sheet */}
      <DailyLogSheet open={logOpen} onClose={() => setLogOpen(false)} />
      <PartsSheet open={partsOpen} onClose={() => setPartsOpen(false)} parts={ro?.parts || []} roNumber={ro?.roNumber} roId={ro?.id} canEdit={!hbmOnly} />
      <PartsActivitySheet open={partsActivityOpen} onClose={() => setPartsActivityOpen(false)} />
      <HbmFeedSheet open={hbmFeedOpen} onClose={() => setHbmFeedOpen(false)} onSeen={markHbmSeen} />
      <CustomerEditSheet open={editOpen} onClose={() => setEditOpen(false)} ro={ro} />
      <TaskSheet open={taskOpen} onClose={() => setTaskOpen(false)} ro={ro} />
    </div>
  )
}
