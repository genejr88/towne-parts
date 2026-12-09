import { useState, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Send, Download, AlertTriangle, Save } from 'lucide-react'
import toast from 'react-hot-toast'
import { jsPDF } from 'jspdf'
import { prestorageApi, rosApi } from '@/lib/api'
import Modal from '@/components/ui/Modal'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'

// Pre-storage letter (PDF) + "activate pre-storage" on an RO. Used from Supps (per supplement)
// and from the standalone /prestorage page (pick any RO, or create one).
function fmtFullDate(date) {
  return date.toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  })
}

// Skip weekends to find nth business day from a given date
function addBusinessDays(date, n) {
  const d = new Date(date)
  let count = 0
  while (count < n) {
    d.setDate(d.getDate() + 1)
    const dow = d.getDay()
    if (dow !== 0 && dow !== 6) count++
  }
  return d
}

// ── PDF Generator ────────────────────────────────────────────────────────────
function generatePrestoragePDF(ro) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' })
  const W = doc.internal.pageSize.getWidth()
  const margin = 25
  const maxW = W - margin * 2

  const today = new Date()
  const storageStart = addBusinessDays(today, 2)

  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')

  // ── Right-aligned letterhead ──────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.text('TOWNE BODY SHOP', W - margin, 22, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.text('1298 Stratford Avenue', W - margin, 28, { align: 'right' })
  doc.text('Stratford, CT 06615', W - margin, 34, { align: 'right' })
  doc.text('203-375-5288', W - margin, 40, { align: 'right' })

  // ── Date ─────────────────────────────────────────────────────────
  let y = 58
  doc.text(fmtFullDate(today), margin, y)

  // ── Addressee block ──────────────────────────────────────────────
  y = 74
  doc.text(ro.insuranceCompany || '[Insurance Company]', margin, y)

  y = 88
  if (ro.claimNumber) { doc.text(ro.claimNumber, margin, y); y += 6 }
  doc.text(ro.ownerName || '[Customer Name]', margin, y); y += 6
  const vehicle = [ro.vehicleYear, ro.vehicleMake, ro.vehicleModel].filter(Boolean).join(' ') || '[Year Make Model]'
  doc.text(vehicle, margin, y)

  // ── Salutation ───────────────────────────────────────────────────
  y = 118
  doc.text('To Whom it may concern,', margin, y)

  // ── Paragraph 1 ──────────────────────────────────────────────────
  y += 9
  const p1 = 'We are notifying you that there is a pending supplement on this vehicle. In accordance with Connecticut statute 38a-790-7, as the repairer we are requesting a Connecticut licensed appraiser complete the supplement in person at our facility. Our company policy does not permit the use of virtual desk reviews.'
  const lines1 = doc.splitTextToSize(p1, maxW)
  doc.text(lines1, margin, y)
  y += lines1.length * 5.5 + 9

  // ── Paragraph 2 ──────────────────────────────────────────────────
  const p2 = `In an effort to better service our customers and reduce unnecessary delays, storage charges of $125 for the first five days and $175 beyond the fifth day will be charged on any vehicle that is not inspected within 2 business days of the date of this notification. The initial request was sent today, ${fmtFullDate(today)}. Storage will occur starting ${fmtFullDate(storageStart)}.`
  const lines2 = doc.splitTextToSize(p2, maxW)
  doc.text(lines2, margin, y)
  y += lines2.length * 5.5 + 9

  // ── Paragraph 3 ──────────────────────────────────────────────────
  const p3 = 'In accordance with Connecticut statute 14-65i, signage explaining the conditions in which storage charges may be imposed is posted in our office. Furthermore, Connecticut law requires that we grant 8 hours of free storage. Our policy provides 2 days of free storage.'
  const lines3 = doc.splitTextToSize(p3, maxW)
  doc.text(lines3, margin, y)
  y += lines3.length * 5.5 + 9

  // ── Paragraph 4 (bold) ───────────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  const p4 = 'Failure to comply with this request will result in a formal complaint to the Connecticut Department of Insurance.'
  const lines4 = doc.splitTextToSize(p4, maxW)
  doc.text(lines4, margin, y)

  // ── Download ─────────────────────────────────────────────────────
  const lastName = (ro.ownerName || 'customer').trim().split(/\s+/).pop()
  doc.save(`${lastName}_prestorage.pdf`)

  return storageStart
}

// ── Required fields check ────────────────────────────────────────────────────
function getMissingFields(ro) {
  const missing = []
  if (!ro?.ownerName?.trim())       missing.push('ownerName')
  if (!ro?.vehicleYear?.trim() && !ro?.vehicleMake?.trim()) missing.push('vehicle')
  if (!ro?.insuranceCompany?.trim()) missing.push('insuranceCompany')
  if (!ro?.claimNumber?.trim())      missing.push('claimNumber')
  return missing
}

const FIELD_LABELS = {
  ownerName:        'Owner Name',
  vehicle:          'Year & Make',
  insuranceCompany: 'Insurance Company',
  claimNumber:      'Claim Number',
}

// ── Pre-Storage Modal ────────────────────────────────────────────────────────
export default function PreStorageModal({ open, onClose, ro: initialRo }) {
  const queryClient = useQueryClient()
  const [ro, setRo] = useState(initialRo)
  const [forwardToTotal, setForwardToTotal] = useState(true)   // default checked
  const [done, setDone] = useState(false)

  // Inline edit form for missing fields
  const [editForm, setEditForm] = useState({
    ownerName:        initialRo?.ownerName        || '',
    vehicleYear:      initialRo?.vehicleYear       || '',
    vehicleMake:      initialRo?.vehicleMake       || '',
    vehicleModel:     initialRo?.vehicleModel      || '',
    insuranceCompany: initialRo?.insuranceCompany  || '',
    claimNumber:      initialRo?.claimNumber       || '',
  })

  // Reset when opened for a new RO
  useEffect(() => {
    if (open) {
      setRo(initialRo)
      setDone(false)
      setForwardToTotal(true)
      setEditForm({
        ownerName:        initialRo?.ownerName        || '',
        vehicleYear:      initialRo?.vehicleYear       || '',
        vehicleMake:      initialRo?.vehicleMake       || '',
        vehicleModel:     initialRo?.vehicleModel      || '',
        insuranceCompany: initialRo?.insuranceCompany  || '',
        claimNumber:      initialRo?.claimNumber       || '',
      })
    }
  }, [open, initialRo])

  const missingFields = getMissingFields(ro)
  const hasMissing = missingFields.length > 0

  const today = new Date()
  const storageStart = addBusinessDays(today, 2)

  // Save missing fields back to the RO
  const saveMutation = useMutation({
    mutationFn: (data) => rosApi.update(ro.id, data),
    onSuccess: (updated) => {
      // Merge saved data back so modal shows correct values
      setRo((prev) => ({ ...prev, ...updated }))
      queryClient.invalidateQueries({ queryKey: ['supplements-all'] })
      queryClient.invalidateQueries({ queryKey: ['ros'] })
      toast.success('RO updated')
    },
    onError: (err) => toast.error(err.message || 'Failed to save'),
  })

  const handleSaveFields = () => {
    // Validate the fields being entered
    if (!editForm.ownerName.trim())       { toast.error('Customer name is required'); return }
    if (!editForm.vehicleYear.trim() && !editForm.vehicleMake.trim()) {
      toast.error('Year and Make are required'); return
    }
    if (!editForm.insuranceCompany.trim()) { toast.error('Insurance company is required'); return }
    if (!editForm.claimNumber.trim())      { toast.error('Claim number is required'); return }

    saveMutation.mutate({
      ownerName:        editForm.ownerName.trim()        || null,
      vehicleYear:      editForm.vehicleYear.trim()       || null,
      vehicleMake:      editForm.vehicleMake.trim()       || null,
      vehicleModel:     editForm.vehicleModel.trim()      || null,
      insuranceCompany: editForm.insuranceCompany.trim()  || null,
      claimNumber:      editForm.claimNumber.trim()       || null,
    })
  }

  const activateMutation = useMutation({
    mutationFn: (data) => prestorageApi.activate(ro.id, data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['production'] })
      queryClient.invalidateQueries({ queryKey: ['supplements-all'] })
      setDone(true)
      toast.success(res.totalJobId
        ? 'Pre-storage letter generated + Towne Total job created ✓'
        : 'Pre-storage letter generated ✓')
    },
    onError: (err) => toast.error(err.message || 'Failed to activate pre-storage'),
  })

  // Generate PDF and auto-activate prestorage in one click
  const handleGenerate = () => {
    generatePrestoragePDF(ro)
    activateMutation.mutate({
      storageStartDate: storageStart.toISOString(),
      forwardToTotal,
    })
  }

  const vehicle = [ro?.vehicleYear, ro?.vehicleMake, ro?.vehicleModel].filter(Boolean).join(' ')
  const setField = (k) => (e) => setEditForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <Modal open={open} onClose={onClose} title="Generate Pre-Storage Letter">
      <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-0.5">

        {/* ── Missing fields alert ─────────────────────────────────── */}
        {hasMissing && (
          <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-red-400 shrink-0" />
              <p className="text-sm font-bold text-red-300">Required information missing</p>
            </div>
            <p className="text-xs text-red-400/80">
              The following fields are required to generate the letter. Fill them in below and save to the RO.
            </p>

            {/* Missing field indicators */}
            <div className="flex flex-wrap gap-1.5">
              {missingFields.map((f) => (
                <span key={f} className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-300">
                  {FIELD_LABELS[f]}
                </span>
              ))}
            </div>

            {/* Inline edit inputs */}
            <div className="space-y-2 pt-1">
              {missingFields.includes('ownerName') && (
                <Input
                  label="Owner Name *"
                  value={editForm.ownerName}
                  onChange={setField('ownerName')}
                  placeholder="Jane Smith"
                  autoFocus
                />
              )}
              {missingFields.includes('vehicle') && (
                <div className="grid grid-cols-3 gap-2">
                  <Input label="Year *"  value={editForm.vehicleYear}  onChange={setField('vehicleYear')}  placeholder="2022" />
                  <Input label="Make *"  value={editForm.vehicleMake}  onChange={setField('vehicleMake')}  placeholder="Toyota" />
                  <Input label="Model"   value={editForm.vehicleModel} onChange={setField('vehicleModel')} placeholder="Camry" />
                </div>
              )}
              {missingFields.includes('insuranceCompany') && (
                <Input
                  label="Insurance Company *"
                  value={editForm.insuranceCompany}
                  onChange={setField('insuranceCompany')}
                  placeholder="State Farm"
                />
              )}
              {missingFields.includes('claimNumber') && (
                <Input
                  label="Claim Number *"
                  value={editForm.claimNumber}
                  onChange={setField('claimNumber')}
                  placeholder="CLM-00123"
                />
              )}
            </div>

            <Button
              variant="primary"
              loading={saveMutation.isPending}
              onClick={handleSaveFields}
              className="w-full flex items-center justify-center gap-2"
            >
              <Save size={14} />
              Save to RO & Continue
            </Button>
          </div>
        )}

        {/* ── Info preview (shown once all fields are present) ─────── */}
        {!hasMissing && !done && (
          <>
            <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-3 space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-gray-500">Customer</span>
                <span className="text-gray-200 font-semibold">{ro?.ownerName}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-500">Vehicle</span>
                <span className="text-gray-200 font-semibold">{vehicle}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-500">Insurance</span>
                <span className="text-gray-200 font-semibold">{ro?.insuranceCompany}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-500">Claim #</span>
                <span className="text-gray-200 font-mono">{ro?.claimNumber}</span>
              </div>
              <div className="border-t border-gray-700/50 pt-1.5 mt-1.5 flex justify-between text-xs">
                <span className="text-gray-500">Letter date</span>
                <span className="text-gray-100 font-semibold">{fmtFullDate(today)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-500">Storage starts</span>
                <span className="text-amber-300 font-bold">{fmtFullDate(storageStart)}</span>
              </div>
            </div>

            {/* Forward to Towne Total toggle */}
            <button
              onClick={() => setForwardToTotal(!forwardToTotal)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors text-sm ${
                forwardToTotal
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                  : 'bg-gray-800/60 border-gray-700/50 text-gray-400 hover:text-gray-200'
              }`}
            >
              <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                forwardToTotal ? 'bg-blue-500 border-blue-400' : 'border-gray-600'
              }`}>
                {forwardToTotal && <Check size={10} className="text-white" />}
              </div>
              <div className="text-left">
                <p className="font-semibold leading-tight">Create job in Towne Total</p>
                <p className="text-[10px] text-gray-500 mt-0.5">$125 first 5 days · $175/day after · live total on Board</p>
              </div>
              <Send size={14} className="ml-auto shrink-0" />
            </button>

            {/* Single generate button — downloads PDF + activates prestorage */}
            <Button
              variant="primary"
              loading={activateMutation.isPending}
              onClick={handleGenerate}
              className="w-full flex items-center justify-center gap-2"
            >
              <Download size={15} />
              Generate Pre-Storage Letter
            </Button>
          </>
        )}

        {/* ── Success state ────────────────────────────────────────── */}
        {done && (
          <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-4 text-center space-y-1.5">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto">
              <Check size={20} className="text-emerald-400" />
            </div>
            <p className="text-sm font-bold text-emerald-300">Pre-Storage Letter Generated</p>
            <p className="text-xs text-emerald-600">
              PDF downloaded · Board flagged · {forwardToTotal ? 'Towne Total job created' : 'Not forwarded to Total'}
            </p>
          </div>
        )}

        <Button variant="ghost" onClick={onClose} className="w-full">
          Close
        </Button>
      </div>
    </Modal>
  )
}
