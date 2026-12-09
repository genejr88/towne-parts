import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, FileText, Plus, Warehouse, ChevronRight, ArrowLeft } from 'lucide-react'
import toast from 'react-hot-toast'
import { rosApi } from '@/lib/api'
import Spinner from '@/components/ui/Spinner'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import PreStorageModal from '@/components/PreStorageModal'

// Standalone pre-storage letter generator: pick any RO (no supplement needed), or create the RO
// on the spot if it isn't in Parts yet. Same letter + "activate pre-storage" as Supps → Generate Pre-Storage.

const EMPTY_FORM = { roNumber: '', ownerName: '', vehicleYear: '', vehicleMake: '', vehicleModel: '', insuranceCompany: '', claimNumber: '' }

function fmtDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
}

export default function PreStorage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [selected, setSelected] = useState(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(t)
  }, [search])

  const { data: ros = [], isLoading } = useQuery({
    queryKey: ['ros', 'prestorage-pick', debounced],
    queryFn: () => rosApi.list(debounced ? { search: debounced } : {}),
  })
  const shown = ros.slice(0, 40)
  const exactMatch = ros.some((r) => r.roNumber.toLowerCase() === debounced.toLowerCase())

  const openCreate = () => {
    // A number typed in the search box becomes the new RO#
    setForm({ ...EMPTY_FORM, roNumber: /^\d[\w-]*$/.test(debounced) ? debounced : '' })
    setCreating(true)
  }

  const createMutation = useMutation({
    mutationFn: (data) => rosApi.create(data),
    onSuccess: (ro) => {
      queryClient.invalidateQueries({ queryKey: ['ros'] })
      toast.success(`RO ${ro.roNumber} created`)
      setCreating(false)
      setForm(EMPTY_FORM)
      setSelected(ro)
    },
    onError: (err) => toast.error(err.message || 'Could not create the RO'),
  })

  const handleCreate = () => {
    if (!form.roNumber.trim()) { toast.error('RO number is required'); return }
    const data = {}
    for (const [k, v] of Object.entries(form)) data[k] = v.trim() || null
    createMutation.mutate(data)
  }

  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="px-4 py-5 pb-28 max-w-2xl mx-auto">
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-5">
        <Link to="/supplements" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-300 mb-2">
          <ArrowLeft size={12} /> Supplements
        </Link>
        <h1 className="text-xl font-black text-gray-100 tracking-tight flex items-center gap-2">
          <Warehouse size={20} className="text-orange-400" /> Pre-Storage Letter
        </h1>
        <p className="text-xs text-gray-500 mt-1">Pick the RO, or create it if it isn't in Parts yet.</p>
      </motion.div>

      {!creating && (
        <>
          <div className="relative mb-3">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="RO #, customer, claim #, make…"
              className="w-full bg-gray-800 border border-gray-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {debounced && !exactMatch && !isLoading && (
            <button
              onClick={openCreate}
              className="w-full flex items-center gap-2 px-4 py-3 mb-3 rounded-xl border border-dashed border-blue-500/40 bg-blue-600/10 text-blue-300 text-sm font-semibold hover:bg-blue-600/20 transition-colors"
            >
              <Plus size={15} />
              {/^\d[\w-]*$/.test(debounced) ? `RO ${debounced} isn't in Parts. Create it` : 'Not here? Create a new RO'}
            </button>
          )}

          {isLoading ? (
            <div className="flex justify-center py-10"><Spinner /></div>
          ) : shown.length === 0 ? (
            <p className="text-center text-sm text-gray-500 py-8">No ROs found.</p>
          ) : (
            <div className="space-y-2">
              {shown.map((ro) => {
                const vehicle = [ro.vehicleYear, ro.vehicleMake, ro.vehicleModel].filter(Boolean).join(' ')
                return (
                  <button
                    key={ro.id}
                    onClick={() => setSelected(ro)}
                    className="w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl bg-gray-800/60 border border-gray-700/50 hover:border-orange-500/40 hover:bg-gray-800 transition-colors"
                  >
                    <span className="font-mono font-bold text-gray-100 text-sm w-14 shrink-0">{ro.roNumber}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-gray-200 truncate">{ro.ownerName || <span className="text-gray-500">No customer name</span>}</span>
                      <span className="block text-[11px] text-gray-500 truncate">
                        {[vehicle, ro.insuranceCompany].filter(Boolean).join(' · ') || 'No vehicle info'}
                      </span>
                    </span>
                    {ro.prestorageActive && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-300 shrink-0">
                        Storage {ro.prestorageStartDate ? `since ${fmtDate(ro.prestorageStartDate)}` : 'on'}
                      </span>
                    )}
                    <ChevronRight size={15} className="text-gray-600 shrink-0" />
                  </button>
                )
              })}
              {ros.length > shown.length && (
                <p className="text-center text-[11px] text-gray-600 pt-1">Showing {shown.length} of {ros.length}. Search to narrow it down.</p>
              )}
              {!debounced && (
                <button onClick={openCreate} className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-gray-500 hover:text-blue-300">
                  <Plus size={13} /> RO not in Parts? Create one
                </button>
              )}
            </div>
          )}
        </>
      )}

      {creating && (
        <div className="bg-gray-800/60 border border-gray-700/50 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-bold text-gray-100 flex items-center gap-2"><FileText size={15} className="text-blue-400" /> New RO</p>
          <Input label="RO # *" value={form.roNumber} onChange={setField('roNumber')} placeholder="5901" autoFocus={!form.roNumber} />
          <Input label="Customer Name" value={form.ownerName} onChange={setField('ownerName')} placeholder="Jane Smith" autoFocus={!!form.roNumber} />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Year" value={form.vehicleYear} onChange={setField('vehicleYear')} placeholder="2022" />
            <Input label="Make" value={form.vehicleMake} onChange={setField('vehicleMake')} placeholder="Toyota" />
            <Input label="Model" value={form.vehicleModel} onChange={setField('vehicleModel')} placeholder="Camry" />
          </div>
          <Input label="Insurance Company" value={form.insuranceCompany} onChange={setField('insuranceCompany')} placeholder="State Farm" />
          <Input label="Claim Number" value={form.claimNumber} onChange={setField('claimNumber')} placeholder="CLM-00123" />
          <div className="flex gap-2 pt-1">
            <Button variant="secondary" onClick={() => setCreating(false)} className="flex-1">Cancel</Button>
            <Button variant="primary" loading={createMutation.isPending} onClick={handleCreate} className="flex-1">
              Create RO &amp; Continue
            </Button>
          </div>
        </div>
      )}

      {selected && (
        <PreStorageModal
          key={selected.id}
          open={!!selected}
          ro={selected}
          onClose={() => { setSelected(null); queryClient.invalidateQueries({ queryKey: ['ros'] }) }}
        />
      )}
    </div>
  )
}
