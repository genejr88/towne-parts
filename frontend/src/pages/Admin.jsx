import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { Store, Users, Plus, Trash2, UserX, ToggleLeft, ToggleRight, Star, Pencil, KeyRound, Eye, EyeOff, Wrench, ClipboardList, GripVertical } from 'lucide-react'
import toast from 'react-hot-toast'
import { vendorsApi, usersApi, techniciansApi, stagesApi } from '@/lib/api'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Modal from '@/components/ui/Modal'
import Badge from '@/components/ui/Badge'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import { FIGHT_CLASSES } from '@/lib/fightClasses'

// ── Vendors ────────────────────────────────────────────────────────────────────
function VendorModal({ open, onClose, vendor = null }) {
  const queryClient = useQueryClient()
  const isEdit = !!vendor

  const [form, setForm] = useState(
    vendor
      ? { name: vendor.name, phone: vendor.phone || '', email: vendor.email || '', make: vendor.make || '' }
      : { name: '', phone: '', email: '', make: '' }
  )

  // Reset form when vendor changes (switching between edit targets)
  const resetForm = (v) => {
    if (v) {
      setForm({ name: v.name, phone: v.phone || '', email: v.email || '', make: v.make || '' })
    } else {
      setForm({ name: '', phone: '', email: '', make: '' })
    }
  }

  // Sync when vendor prop changes
  const prevVendorId = vendor?.id
  if (vendor?.id !== prevVendorId) resetForm(vendor)

  const mutation = useMutation({
    mutationFn: isEdit
      ? (data) => vendorsApi.update(vendor.id, data)
      : vendorsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
      toast.success(isEdit ? 'Vendor updated' : 'Vendor added')
      if (!isEdit) setForm({ name: '', phone: '', email: '', make: '' })
      onClose()
    },
    onError: (err) => toast.error(err.message || 'Failed to save vendor'),
  })

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const handleSubmit = () => {
    if (!form.name.trim()) { toast.error('Name is required'); return }
    mutation.mutate(form)
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Vendor' : 'Add Vendor'}>
      <div className="space-y-4">
        <Input label="Vendor Name *" value={form.name} onChange={set('name')} placeholder="BMW of Bridgeport, LKQ, etc." autoFocus />
        <Input label="Vehicle Make (for auto-select)" value={form.make} onChange={set('make')} placeholder="BMW, Toyota, Ford…" />
        <Input label="Phone" type="tel" value={form.phone} onChange={set('phone')} placeholder="(555) 555-5555" />
        <Input label="Email" type="email" value={form.email} onChange={set('email')} placeholder="orders@vendor.com" />
        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            variant="primary"
            loading={mutation.isPending}
            onClick={handleSubmit}
            className="flex-1"
          >
            {isEdit ? 'Save Changes' : 'Add Vendor'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function VendorSection() {
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editVendor, setEditVendor] = useState(null)

  const { data: vendors, isLoading } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => vendorsApi.list({ all: true }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }) => vendorsApi.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vendors'] }),
    onError: (err) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: vendorsApi.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
      toast.success('Vendor removed')
    },
    onError: (err) => toast.error(err.message || 'Cannot remove vendor in use'),
  })

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Store size={18} className="text-blue-400" />
          <h2 className="text-base font-bold text-gray-100">Vendors</h2>
          {vendors && <Badge variant="default">{vendors.length}</Badge>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
          <Plus size={15} /> Add
        </Button>
      </div>

      <p className="text-xs text-gray-500 mb-3">
        ★ = default vendor — auto-selected when creating a new RO
      </p>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : vendors?.length === 0 ? (
        <EmptyState icon={Store} title="No vendors" description="Add your first vendor" />
      ) : (
        <div className="space-y-2">
          {vendors.map((v) => (
            <motion.div
              key={v.id}
              layout
              className={`border rounded-xl px-4 py-3.5 flex items-center gap-3 transition-colors ${
                v.isDefault
                  ? 'bg-amber-950/30 border-amber-500/40'
                  : 'bg-gray-800/60 border-gray-700/50'
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-gray-100 truncate">{v.name}</p>
                  {v.isDefault && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300">
                      Default
                    </span>
                  )}
                  {!v.isActive && <Badge variant="gray">Inactive</Badge>}
                </div>
                {v.make && (
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 mt-0.5">
                    {v.make}
                  </span>
                )}
                {v.phone && <p className="text-xs text-gray-500 mt-0.5">{v.phone}</p>}
                {v.email && <p className="text-xs text-gray-500">{v.email}</p>}
              </div>

              {/* Edit */}
              <button
                onClick={() => setEditVendor(v)}
                className="p-1.5 text-gray-600 hover:text-blue-400 transition-colors rounded-lg"
                title="Edit vendor"
              >
                <Pencil size={15} />
              </button>

              {/* Star = set as default */}
              <button
                onClick={() => updateMutation.mutate({ id: v.id, isDefault: !v.isDefault })}
                className={`p-1.5 transition-colors rounded-lg ${
                  v.isDefault
                    ? 'text-amber-400 hover:text-amber-300'
                    : 'text-gray-600 hover:text-amber-400'
                }`}
                title={v.isDefault ? 'Remove default' : 'Set as default'}
              >
                <Star size={16} className={v.isDefault ? 'fill-amber-400' : ''} />
              </button>

              {/* Toggle active */}
              <button
                onClick={() => updateMutation.mutate({ id: v.id, isActive: !v.isActive })}
                className={`p-1.5 transition-colors rounded-lg ${
                  v.isActive
                    ? 'text-emerald-400 hover:text-emerald-300'
                    : 'text-gray-600 hover:text-gray-400'
                }`}
                title={v.isActive ? 'Deactivate' : 'Activate'}
              >
                {v.isActive ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
              </button>

              <button
                onClick={() => {
                  if (window.confirm(`Remove vendor "${v.name}"?`)) {
                    deleteMutation.mutate(v.id)
                  }
                }}
                className="p-1.5 text-gray-600 hover:text-red-400 transition-colors rounded-lg"
              >
                <Trash2 size={16} />
              </button>
            </motion.div>
          ))}
        </div>
      )}

      {/* Add modal */}
      <VendorModal open={addOpen} onClose={() => setAddOpen(false)} />

      {/* Edit modal */}
      <AnimatePresence>
        {editVendor && (
          <VendorModal
            key={editVendor.id}
            open={!!editVendor}
            vendor={editVendor}
            onClose={() => setEditVendor(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Users ──────────────────────────────────────────────────────────────────────
function UserModal({ open, onClose, user = null }) {
  const queryClient = useQueryClient()
  const isEdit = !!user

  const [form, setForm] = useState(
    user
      ? { name: user.name || '', username: user.username, role: user.role, newPassword: '', confirmPassword: '' }
      : { name: '', username: '', password: '', role: 'USER' }
  )
  const [showPw, setShowPw] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const mutation = useMutation({
    mutationFn: isEdit
      ? (data) => usersApi.update(user.id, data)
      : usersApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success(isEdit ? 'User updated' : 'User created')
      if (!isEdit) setForm({ name: '', username: '', password: '', role: 'USER' })
      onClose()
    },
    onError: (err) => toast.error(err.message || 'Failed to save user'),
  })

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const handleSubmit = () => {
    if (isEdit) {
      // Validate password change if provided
      if (form.newPassword) {
        if (form.newPassword.length < 6) { toast.error('Password must be at least 6 characters'); return }
        if (form.newPassword !== form.confirmPassword) { toast.error('Passwords do not match'); return }
      }
      const payload = {
        name: form.name,
        username: form.username,
        role: form.role,
      }
      if (form.newPassword) payload.password = form.newPassword
      mutation.mutate(payload)
    } else {
      if (!form.username.trim() || !form.password.trim()) {
        toast.error('Username and password are required')
        return
      }
      if (form.password.length < 6) { toast.error('Password must be at least 6 characters'); return }
      mutation.mutate(form)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Edit ${user.name || user.username}` : 'Add User'}>
      <div className="space-y-4">
        <Input label="Full Name" value={form.name} onChange={set('name')} placeholder="John Smith" autoFocus={!isEdit} />
        <Input
          label="Username *"
          value={form.username}
          onChange={set('username')}
          placeholder="jsmith"
          autoCapitalize="none"
          autoFocus={isEdit}
        />
        <Select label="Role" value={form.role} onChange={set('role')}>
          <option value="USER">User (Staff)</option>
          <option value="ADMIN">Admin</option>
        </Select>

        {isEdit ? (
          <>
            <div className="border-t border-gray-700/50 pt-4">
              <p className="text-xs text-gray-500 mb-3">Reset password — leave blank to keep current</p>
              <div className="space-y-3">
                <div className="relative">
                  <Input
                    label="New Password"
                    type={showPw ? 'text' : 'password'}
                    value={form.newPassword}
                    onChange={set('newPassword')}
                    placeholder="Min 6 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-[34px] text-gray-500 hover:text-gray-300 transition-colors"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {form.newPassword && (
                  <div className="relative">
                    <Input
                      label="Confirm Password"
                      type={showConfirm ? 'text' : 'password'}
                      value={form.confirmPassword}
                      onChange={set('confirmPassword')}
                      placeholder="Repeat new password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-3 top-[34px] text-gray-500 hover:text-gray-300 transition-colors"
                    >
                      {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="relative">
            <Input
              label="Password *"
              type={showPw ? 'text' : 'password'}
              value={form.password}
              onChange={set('password')}
              placeholder="Min 6 characters"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-[34px] text-gray-500 hover:text-gray-300 transition-colors"
            >
              {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button variant="primary" loading={mutation.isPending} onClick={handleSubmit} className="flex-1">
            {isEdit ? 'Save Changes' : 'Create User'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function UsersSection() {
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editUser, setEditUser] = useState(null)

  const { data: users, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: usersApi.list,
  })

  const deleteMutation = useMutation({
    mutationFn: usersApi.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('User removed')
    },
    onError: (err) => toast.error(err.message || 'Failed to remove user'),
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-blue-400" />
          <h2 className="text-base font-bold text-gray-100">Users</h2>
          {users && <Badge variant="default">{users.length}</Badge>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
          <Plus size={15} /> Add
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : users?.length === 0 ? (
        <EmptyState icon={Users} title="No users" description="Add the first user account" />
      ) : (
        <div className="space-y-2">
          {users.map((u) => (
            <motion.div
              key={u.id}
              layout
              className="bg-gray-800/60 border border-gray-700/50 rounded-xl px-4 py-3.5 flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-blue-400 flex items-center justify-center shrink-0">
                <span className="text-sm font-bold text-white">
                  {(u.name || u.username)?.[0]?.toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-gray-100 truncate">{u.name || u.username}</p>
                  <Badge variant={u.role === 'ADMIN' ? 'blue' : 'gray'}>
                    {u.role === 'ADMIN' ? 'Admin' : 'Staff'}
                  </Badge>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">@{u.username}</p>
              </div>

              {/* Edit / reset password */}
              <button
                onClick={() => setEditUser(u)}
                className="p-1.5 text-gray-600 hover:text-blue-400 transition-colors rounded-lg"
                title="Edit user / reset password"
              >
                <Pencil size={15} />
              </button>

              <button
                onClick={() => {
                  if (window.confirm(`Remove user "${u.name || u.username}"?`)) {
                    deleteMutation.mutate(u.id)
                  }
                }}
                className="p-1.5 text-gray-600 hover:text-red-400 transition-colors rounded-lg"
              >
                <UserX size={16} />
              </button>
            </motion.div>
          ))}
        </div>
      )}

      <UserModal open={addOpen} onClose={() => setAddOpen(false)} />

      <AnimatePresence>
        {editUser && (
          <UserModal
            key={editUser.id}
            open={!!editUser}
            user={editUser}
            onClose={() => setEditUser(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Technicians ────────────────────────────────────────────────────────────────
function TechnicianModal({ open, onClose, tech = null }) {
  const queryClient = useQueryClient()
  const isEdit = !!tech
  const [name, setName] = useState(tech?.name || '')

  // Sync if the prop changes
  const prevId = tech?.id
  if (tech?.id !== prevId) setName(tech?.name || '')

  const mutation = useMutation({
    mutationFn: isEdit
      ? (data) => techniciansApi.update(tech.id, data)
      : techniciansApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['technicians'] })
      toast.success(isEdit ? 'Technician updated' : 'Technician added')
      if (!isEdit) setName('')
      onClose()
    },
    onError: (err) => toast.error(err.message || 'Failed to save'),
  })

  // Profile card shown when someone taps this tech's photo on the after-the-fact TV screen
  const [profile, setProfile] = useState(() => ({ ...(tech?.profile || {}) }))
  const setP = (k) => (e) => setProfile((p) => ({ ...p, [k]: e.target.value }))

  const handleSubmit = () => {
    if (!name.trim()) { toast.error('Name is required'); return }
    mutation.mutate({ name: name.trim(), profile })
  }

  const area = 'w-full bg-gray-900 border border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-blue-500/60'

  // Headshot: stored in Towne Tools (one photo per person for both apps and the TV screen)
  const { data: photos = {} } = useQuery({ queryKey: ['technician-photos'], queryFn: techniciansApi.photos, enabled: isEdit })
  const [photoBusy, setPhotoBusy] = useState(false)
  const [newPhoto, setNewPhoto] = useState(null)
  const photo = newPhoto || (isEdit ? photos[tech.name] : null)
  const pickPhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoBusy(true)
    try {
      // Shrink to at most 1000 px on the long side before sending
      const bmp = await createImageBitmap(file)
      const scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height))
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) })
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
      const { photoUrl } = await techniciansApi.setPhoto(tech.id, canvas.toDataURL('image/jpeg', 0.88))
      setNewPhoto(photoUrl)
      queryClient.invalidateQueries({ queryKey: ['technician-photos'] })
      toast.success('Photo saved — the TV screen picks it up within a minute')
    } catch (err) {
      toast.error(err.message?.includes('decode') || err.name === 'InvalidStateError' ? 'That photo format can’t be read here. Try a JPEG or PNG.' : (err.message || 'Could not save the photo'))
    } finally {
      setPhotoBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Technician' : 'Add Technician'}>
      <div className="space-y-4">
        <Input
          label="Technician Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="First name or initials"
          autoFocus
        />
        {isEdit && (
          <div className="flex items-center gap-4">
            {photo
              ? <img src={photo} alt={tech.name} className="w-20 h-20 rounded-full object-cover ring-2 ring-gray-700 bg-gray-800" />
              : <div className="w-20 h-20 rounded-full grid place-items-center bg-gray-800 ring-2 ring-gray-700 text-2xl font-black text-gray-400">{tech.name.slice(0, 1).toUpperCase()}</div>}
            <div>
              <label className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-700 text-sm font-semibold text-gray-200 cursor-pointer hover:bg-gray-800 ${photoBusy ? 'opacity-50 pointer-events-none' : ''}`}>
                {photoBusy ? 'Saving…' : photo ? 'Change photo' : 'Add photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickPhoto} />
              </label>
              <p className="text-[11px] text-gray-600 mt-1.5">Saved in Towne Tools too — one photo for both.</p>
            </div>
          </div>
        )}
        <div className="pt-1 border-t border-gray-800 space-y-3">
          <p className="pt-3 text-xs text-gray-500">Profile — shows when someone taps their photo on the after-the-fact TV screen. All optional.</p>
          <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
            <Input label="Role" value={profile.role || ''} onChange={setP('role')} placeholder="Body tech, painter, prep…" />
            <Input label="At Towne since" value={profile.since || ''} onChange={setP('since')} placeholder="2019" inputMode="numeric" />
          </div>
          <Input label="Specialties" value={profile.specialties || ''} onChange={setP('specialties')} placeholder="Frame work, aluminum, Tesla…  (commas between)" />
          <Input label="Languages" value={profile.languages || ''} onChange={setP('languages')} placeholder="Ukrainian, Russian, English" />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-300">About</label>
            <textarea rows={3} value={profile.about || ''} onChange={setP('about')} maxLength={600} className={area} placeholder="A couple of sentences about them" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-300">Fun fact</label>
            <textarea rows={2} value={profile.funFact || ''} onChange={setP('funFact')} maxLength={300} className={area} placeholder="Something the crew would laugh at" />
          </div>
          <Select label="Job title in Head 2 Head (the TV's hidden brawl game)" value={profile.fightClass || ''} onChange={setP('fightClass')}>
            <option value="">None (shop items only)</option>
            {FIGHT_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </div>
        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            variant="primary"
            loading={mutation.isPending}
            onClick={handleSubmit}
            className="flex-1"
          >
            {isEdit ? 'Save Changes' : 'Add Technician'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function TechniciansSection() {
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editTech, setEditTech] = useState(null)

  const { data: techs, isLoading } = useQuery({
    queryKey: ['technicians-admin'],
    queryFn: () => techniciansApi.list({ all: true }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }) => techniciansApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['technicians-admin'] })
      queryClient.invalidateQueries({ queryKey: ['technicians'] })
    },
    onError: (err) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: techniciansApi.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['technicians-admin'] })
      queryClient.invalidateQueries({ queryKey: ['technicians'] })
      toast.success('Technician removed')
    },
    onError: (err) => toast.error(err.message),
  })

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Wrench size={18} className="text-blue-400" />
          <h2 className="text-base font-bold text-gray-100">Technicians</h2>
          {techs && <Badge variant="default">{techs.length}</Badge>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
          <Plus size={15} /> Add
        </Button>
      </div>

      <p className="text-xs text-gray-500 mb-3">
        Names shown when assigning a tech on the production board
      </p>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : techs?.length === 0 ? (
        <EmptyState icon={Wrench} title="No technicians" description="Add your first technician" />
      ) : (
        <div className="space-y-2">
          {techs.map((t) => (
            <motion.div
              key={t.id}
              layout
              className={`border rounded-xl px-4 py-3.5 flex items-center gap-3 transition-colors ${
                t.isActive
                  ? 'bg-gray-800/60 border-gray-700/50'
                  : 'bg-gray-900/40 border-gray-800/50 opacity-60'
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-blue-400 flex items-center justify-center shrink-0">
                <span className="text-sm font-bold text-white">
                  {t.name?.[0]?.toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-gray-100 truncate">{t.name}</p>
                  {!t.isActive && <Badge variant="gray">Inactive</Badge>}
                </div>
              </div>

              <button
                onClick={() => setEditTech(t)}
                className="p-1.5 text-gray-600 hover:text-blue-400 transition-colors rounded-lg"
                title="Edit"
              >
                <Pencil size={15} />
              </button>

              <button
                onClick={() => updateMutation.mutate({ id: t.id, isActive: !t.isActive })}
                className={`p-1.5 transition-colors rounded-lg ${
                  t.isActive
                    ? 'text-emerald-400 hover:text-emerald-300'
                    : 'text-gray-600 hover:text-gray-400'
                }`}
                title={t.isActive ? 'Deactivate' : 'Activate'}
              >
                {t.isActive ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
              </button>

              <button
                onClick={() => {
                  if (window.confirm(`Remove technician "${t.name}"?`)) {
                    deleteMutation.mutate(t.id)
                  }
                }}
                className="p-1.5 text-gray-600 hover:text-red-400 transition-colors rounded-lg"
              >
                <Trash2 size={16} />
              </button>
            </motion.div>
          ))}
        </div>
      )}

      <TechnicianModal open={addOpen} onClose={() => setAddOpen(false)} />

      <AnimatePresence>
        {editTech && (
          <TechnicianModal
            key={editTech.id}
            open={!!editTech}
            tech={editTech}
            onClose={() => setEditTech(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Production Stages ─────────────────────────────────────────────────────────
function StageModal({ open, onClose, stage = null }) {
  const queryClient = useQueryClient()
  const isEdit = !!stage
  const [name, setName] = useState(stage?.name || '')

  // Sync when editing different stages
  useEffect(() => {
    setName(stage?.name || '')
  }, [stage?.id])

  const mutation = useMutation({
    mutationFn: isEdit
      ? (data) => stagesApi.update(stage.id, data)
      : stagesApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stages-admin'] })
      queryClient.invalidateQueries({ queryKey: ['stages'] })
      toast.success(isEdit ? 'Stage updated' : 'Stage added')
      if (!isEdit) setName('')
      onClose()
    },
    onError: (err) => toast.error(err.message || 'Failed to save'),
  })

  const handleSubmit = () => {
    if (!name.trim()) { toast.error('Stage name is required'); return }
    mutation.mutate({ name: name.trim() })
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Stage' : 'Add Stage'}>
      <div className="space-y-4">
        <Input
          label="Stage Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          placeholder="e.g. Frame, Alignment, Polish…"
          autoFocus
        />
        <p className="text-xs text-gray-500">
          Stage names appear as chips on the production board. Changes take effect immediately.
        </p>
        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            variant="primary"
            loading={mutation.isPending}
            onClick={handleSubmit}
            className="flex-1"
          >
            {isEdit ? 'Save Changes' : 'Add Stage'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function StagesSection() {
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editStage, setEditStage] = useState(null)

  const { data: stages, isLoading } = useQuery({
    queryKey: ['stages-admin'],
    queryFn: () => stagesApi.list({ all: true }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }) => stagesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stages-admin'] })
      queryClient.invalidateQueries({ queryKey: ['stages'] })
    },
    onError: (err) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: stagesApi.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stages-admin'] })
      queryClient.invalidateQueries({ queryKey: ['stages'] })
      toast.success('Stage removed')
    },
    onError: (err) => toast.error(err.message),
  })

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <ClipboardList size={18} className="text-blue-400" />
          <h2 className="text-base font-bold text-gray-100">Production Stages</h2>
          {stages && <Badge variant="default">{stages.filter(s => s.isActive).length} active</Badge>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
          <Plus size={15} /> Add
        </Button>
      </div>

      <p className="text-xs text-gray-500 mb-3">
        Stages shown on the production board when selecting a vehicle's current phase
      </p>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : stages?.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No stages" description="Add production stages for your shop" />
      ) : (
        <div className="space-y-1.5">
          {stages.map((s) => (
            <motion.div
              key={s.id}
              layout
              className={`border rounded-xl px-3.5 py-2.5 flex items-center gap-2 transition-colors ${
                s.isActive
                  ? 'bg-gray-800/60 border-gray-700/50'
                  : 'bg-gray-900/40 border-gray-800/50 opacity-50'
              }`}
            >
              <GripVertical size={14} className="text-gray-600 shrink-0" />

              <p className={`flex-1 text-sm font-semibold truncate ${s.isActive ? 'text-gray-100' : 'text-gray-500'}`}>
                {s.name}
              </p>

              {!s.isActive && <Badge variant="gray">Hidden</Badge>}

              {/* Edit */}
              <button
                onClick={() => setEditStage(s)}
                className="p-1.5 text-gray-600 hover:text-blue-400 transition-colors rounded-lg"
                title="Rename stage"
              >
                <Pencil size={14} />
              </button>

              {/* Toggle active (show/hide on board) */}
              <button
                onClick={() => updateMutation.mutate({ id: s.id, isActive: !s.isActive })}
                className={`p-1.5 transition-colors rounded-lg ${
                  s.isActive
                    ? 'text-emerald-400 hover:text-emerald-300'
                    : 'text-gray-600 hover:text-gray-400'
                }`}
                title={s.isActive ? 'Hide from board' : 'Show on board'}
              >
                {s.isActive ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
              </button>

              {/* Delete */}
              <button
                onClick={() => {
                  if (window.confirm(`Remove stage "${s.name}"? This won't affect ROs already assigned to it.`)) {
                    deleteMutation.mutate(s.id)
                  }
                }}
                className="p-1.5 text-gray-600 hover:text-red-400 transition-colors rounded-lg"
                title="Delete stage"
              >
                <Trash2 size={14} />
              </button>
            </motion.div>
          ))}
        </div>
      )}

      <StageModal open={addOpen} onClose={() => setAddOpen(false)} />

      <AnimatePresence>
        {editStage && (
          <StageModal
            key={editStage.id}
            open={!!editStage}
            stage={editStage}
            onClose={() => setEditStage(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Main Admin page ────────────────────────────────────────────────────────────
export default function Admin() {
  return (
    <div className="overflow-y-auto pb-28 px-4 py-5">
      <div className="max-w-lg mx-auto">
        <h1 className="text-xl font-bold text-gray-100 mb-6">Admin</h1>

        <VendorSection />

        <div className="border-t border-gray-700/50 pt-6 mb-6">
          <TechniciansSection />
        </div>

        <div className="border-t border-gray-700/50 pt-6 mb-6">
          <StagesSection />
        </div>

        <div className="border-t border-gray-700/50 pt-6">
          <UsersSection />
        </div>
      </div>
    </div>
  )
}
