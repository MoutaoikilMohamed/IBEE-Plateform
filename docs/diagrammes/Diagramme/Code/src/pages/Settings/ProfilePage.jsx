// pages/Settings/ProfilePage.jsx
import React, { useState, useEffect, useRef } from 'react'
import { Eye, EyeOff, Camera, Trash2, UserRound } from 'lucide-react'
import { useMe, useUpdateMe }    from '../../hooks/useMe'
import useAuthStore              from '../../store/useAuthStore'
import usePreferencesStore       from '../../store/usePreferencesStore'
import { useApiculteur } from '../../hooks/useApiculteurs'
import { resolveAssetUrl } from '../../api/apiculteurs'
import { uploadUserProfilePicture } from '../../api/auth'
// Import des nouvelles fenêtres de validation
import SaveConfirmModal from './components/SaveConfirmModal'
import SaveSuccessModal from './components/SaveSuccessModal'

// ── Toggle ────────────────────────────────────────────────────────────────────
const Toggle = ({ checked, onChange, disabled = false }) => (
  <button
    type      = "button"
    role      = "switch"
    aria-checked = {checked}
    disabled  = {disabled}
    onClick   = {() => !disabled && onChange(!checked)}
    className = {`
      relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center
      rounded-full border-2 border-transparent transition-colors duration-200
      focus:outline-none
      ${checked   ? 'bg-amber-400' : 'bg-gray-200'}
      ${disabled  ? 'opacity-50 cursor-not-allowed' : ''}
    `}
  >
    <span
      className = {`
        inline-block h-4 w-4 rounded-full bg-white shadow-md
        transition-transform duration-200 ease-in-out
        ${checked ? 'translate-x-5' : 'translate-x-0'}
      `}
    />
  </button>
)

// ── Field row ─────────────────────────────────────────────────────────────────
const FieldRow = ({ label, children, last = false }) => (
  <div className={`px-5 py-4 ${!last ? 'border-b border-gray-100' : ''}`}>
    <label className="block text-sm font-medium text-gray-800 mb-2">{label}</label>
    {children}
  </div>
)

const BareInput = ({ value, onChange, placeholder, readOnly = false, type = 'text' }) => (
  <input
    type        = {type}
    value       = {value}
    onChange    = {onChange}
    placeholder = {placeholder}
    readOnly    = {readOnly}
    className   = {`w-full text-sm border-none outline-none bg-transparent placeholder:text-gray-300
                    ${readOnly ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700'}`}
  />
)

const PasswordRow = ({ label, value, onChange, placeholder, show, onToggleShow, last = false }) => (
  <div className={`px-5 py-4 ${!last ? 'border-b border-gray-100' : ''}`}>
    <label className="block text-sm font-medium text-gray-800 mb-2">{label}</label>
    <div className="flex items-center justify-between">
      <input
        type        = {show ? 'text' : 'password'}
        value       = {value}
        onChange    = {onChange}
        placeholder = {placeholder}
        className   = "flex-1 text-sm border-none outline-none bg-transparent text-gray-700 placeholder:text-gray-300"
      />
      <button onClick={onToggleShow} className="text-gray-300 hover:text-gray-500 ml-2 flex-shrink-0">
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  </div>
)

// ── Constants ─────────────────────────────────────────────────────────────────
const ROLE_LABEL = { superuser: 'Super admin', admin: 'Admin', technician: 'Technicien', user: 'Utilisateur' }
const ROLE_BADGE = {
  superuser: 'bg-purple-100 text-purple-600',
  admin    : 'bg-amber-100  text-amber-600',
  technician: 'bg-emerald-100 text-emerald-600',
  user     : 'bg-blue-100   text-blue-600',
}

// ── Page ──────────────────────────────────────────────────────────────────────
const ProfilePage = () => {
  const { data: me, isLoading } = useMe()
  const { mutateAsync: updateMe, isPending: saving, error } = useUpdateMe()
  const storeUser = useAuthStore(s => s.user)
  const setStoreUser = useAuthStore(s => s.setUser)
  const photoInputRef = useRef(null)

  // ── Profile fields (backed by DB) ─────────────────────────────────────────
  const [fullName,    setFullName]    = useState('')
  const [email,       setEmail]       = useState('')
  const [phone,       setPhone]       = useState('')
  const [location,    setLocation]    = useState('')
  const [profilePhotoFile, setProfilePhotoFile] = useState(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState(null)
  const [removeProfilePhoto, setRemoveProfilePhoto] = useState(false)

  // ── Password ──────────────────────────────────────────────────────────────
  const [currentPwd,  setCurrentPwd]  = useState('')
  const [newPwd,      setNewPwd]      = useState('')
  const [confirmPwd,  setConfirmPwd]  = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew,     setShowNew]     = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [pwdError,    setPwdError]    = useState('')
  const [activeSection, setActiveSection] = useState('profile')

  // ── Workflow Modals Save States ───────────────────────────────────────────
  const [isConfirmSaveOpen, setIsConfirmSaveOpen] = useState(false)
  const [isSuccessSaveOpen, setIsSuccessSaveOpen] = useState(false)
  const [pendingPayload, setPendingPayload] = useState(null)

  // ── Preferences (localStorage via Zustand persist) ────────────────────────
  const {
    notifUrgentOnly, setNotifUrgentOnly,
    notifAllAlerts,  setNotifAllAlerts,
    darkMode,        setDarkMode,
  } = usePreferencesStore()

  // Populate from /auth/me response
  useEffect(() => {
    if (!me) return
    setFullName(me.full_name ?? '')
    setEmail(me.email        ?? '')
    setPhone(me.phone        ?? '')
    setLocation(me.location  ?? '')
    setProfilePhotoFile(null)
    setProfilePhotoPreview(null)
    setRemoveProfilePhoto(false)
  }, [me])

  const role        = me?.role ?? storeUser?.role ?? ''
  const roleLabel   = ROLE_LABEL[role] ?? role
  const displayName = me?.full_name || me?.email?.split('@')[0] || 'User'
  const initials    = displayName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const profilePhotoUrl = removeProfilePhoto
    ? null
    : profilePhotoPreview || resolveAssetUrl(me?.profile_photo_url)

  const apiculteurId = me?.apiculteur_id ?? storeUser?.apiculteur_id
  const { data: apiculteur } = useApiculteur(apiculteurId)

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setPwdError('Veuillez choisir une image valide.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setPwdError('La photo ne doit pas dépasser 5MB.')
      return
    }

    setPwdError('')
    setProfilePhotoFile(file)
    setRemoveProfilePhoto(false)
    setProfilePhotoPreview(URL.createObjectURL(file))
  }

  const handleRemovePhoto = () => {
    setProfilePhotoFile(null)
    setProfilePhotoPreview(null)
    setRemoveProfilePhoto(true)
    if (photoInputRef.current) photoInputRef.current.value = ''
  }

  // Déclenché par le bouton "Enregistrer" : validation et préparation du payload
  const handleSaveClick = () => {
    setPwdError('')
    if (!me?.id) return

    const payload = {}

    if (fullName.trim() !== (me.full_name ?? '')) payload.full_name = fullName.trim()
    if (email.trim()    !==  me.email)            payload.email     = email.trim()
    if (phone.trim()    !== (me.phone    ?? ''))  payload.phone     = phone.trim()
    if (location.trim() !== (me.location ?? ''))  payload.location  = location.trim()
    if (removeProfilePhoto) {
      payload.profile_picture_id = null
      payload.profile_photo_url = null
    }

    if (newPwd) {
      if (newPwd !== confirmPwd) { setPwdError('Les mots de passe ne correspondent pas.'); return }
      if (newPwd.length < 6)     { setPwdError('Minimum 6 caractères.'); return }
      payload.password = newPwd
    }

    if (!Object.keys(payload).length && !profilePhotoFile && !newPwd) return

    // Mettre de côté les données et ouvrir la fenêtre de confirmation 1
    setPendingPayload(payload)
    setIsConfirmSaveOpen(true)
  }

  // Exécuté après clic sur "Confirmer" dans SaveConfirmModal
  const handleConfirmSave = async () => {
    if (!pendingPayload || !me?.id) return

    try {
      const payload = { ...pendingPayload }
      if (profilePhotoFile) {
        const picture = await uploadUserProfilePicture(profilePhotoFile)
        payload.profile_picture_id = picture.id
        payload.profile_photo_url = picture.url
      }

      const updatedUser = await updateMe({ id: me.id, data: payload })
      setStoreUser(updatedUser)
      setCurrentPwd('')
      setNewPwd('')
      setConfirmPwd('')
      setProfilePhotoFile(null)
      setProfilePhotoPreview(null)
      setRemoveProfilePhoto(false)
      setPendingPayload(null)
      setIsConfirmSaveOpen(false)
      // Ouvrir la fenêtre de succès 2
      setIsSuccessSaveOpen(true)
    } catch {
      setIsConfirmSaveOpen(false)
    }
  }

  return (
    <div className="min-h-full p-8 relative" style={{ background: '#FDFAF4' }}>
      <div className="mx-auto bg-white p-8 rounded-2xl">

        {/* ── Page header ── */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Compte personnel</h1>
            <p className="text-sm text-gray-400 mt-1">
              Gérez séparément vos informations, votre sécurité et vos préférences d'interface.
            </p>
          </div>

          {/* Avatar + name + role */}
          <div className="flex items-center gap-3 flex-shrink-0 ml-8">
            <div className="relative">
              <div className="w-16 h-16 overflow-hidden rounded-full bg-white border-2 border-purple-200
                              flex items-center justify-center text-base font-bold text-gray-400">
                {profilePhotoUrl ? (
                  <img src={profilePhotoUrl} alt={displayName} className="h-full w-full object-cover" />
                ) : initials ? (
                  initials
                ) : (
                  <UserRound className="h-7 w-7" />
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white
                           border border-gray-200 flex items-center justify-center hover:bg-gray-50"
                title="Changer la photo"
              >
                <Camera className="w-2.5 h-2.5 text-gray-400" />
              </button>
              {profilePhotoUrl ? (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="absolute -right-7 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-red-50 text-red-400 hover:bg-red-100"
                  title="Supprimer la photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <div>
              <p className="text-base font-bold text-gray-900">{displayName}</p>
              <span className={`inline-block px-3 py-0.5 rounded-full text-xs font-semibold capitalize mt-1
                               ${ROLE_BADGE[role] ?? 'bg-gray-100 text-gray-500'}`}>
                {roleLabel}
              </span>
            </div>
          </div>
        </div>

        <nav className="mb-6 flex flex-wrap gap-2 border-b border-gray-100 pb-4" aria-label="Sections du compte">
          {[
            ['profile', 'Profil'],
            ['security', 'Sécurité'],
            ['preferences', 'Préférences'],
          ].map(([section, label]) => (
            <button
              key={section}
              type="button"
              onClick={() => setActiveSection(section)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${activeSection === section ? 'bg-amber-500 text-white shadow-sm' : 'bg-gray-50 text-gray-500 hover:bg-amber-50 hover:text-amber-700'}`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="mx-auto max-w-3xl">

          {activeSection === 'profile' && <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="text-base font-bold text-gray-900">Profile</h2>
            </div>

            <FieldRow label="Nom & Prénom">
              <BareInput value={fullName} onChange={e => setFullName(e.target.value)}
                placeholder="Nom & prénom" />
            </FieldRow>

            <FieldRow label="Adresse e-mail">
              <BareInput value={email} onChange={e => setEmail(e.target.value)}
                placeholder="exemple@mail.com" />
            </FieldRow>

            <FieldRow label="Téléphone">
              <BareInput value={phone} onChange={e => setPhone(e.target.value)}
                placeholder="+212 6000000000" />
            </FieldRow>

            <FieldRow label="Emplacement">
              <BareInput value={location} onChange={e => setLocation(e.target.value)}
                placeholder="Agadir, Souss-Massa" />
            </FieldRow>

            <FieldRow label="Entreprise">
              <BareInput value={apiculteur?.company_name ?? ''} readOnly placeholder="—" />
            </FieldRow>

            <FieldRow label="Rôle" last>
              <p className="text-sm text-gray-700">{roleLabel}</p>
            </FieldRow>
          </div>}

          {activeSection !== 'profile' && <div className="flex flex-col gap-6">

            {activeSection === 'security' && <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h2 className="text-base font-bold text-gray-900">Changer le mot de passe</h2>
                <p className="text-xs text-gray-400 mt-0.5">Laissez vide pour ne pas modifier</p>
              </div>

              <PasswordRow label="Mot de passe actuel" value={currentPwd}
                onChange={e => setCurrentPwd(e.target.value)}
                placeholder="••••••••••••••••••••••"
                show={showCurrent} onToggleShow={() => setShowCurrent(v => !v)} />

              <PasswordRow label="Nouveau mot de passe" value={newPwd}
                onChange={e => setNewPwd(e.target.value)}
                placeholder="••••••••••••••••••••••"
                show={showNew} onToggleShow={() => setShowNew(v => !v)} />

              <PasswordRow label="Confirmer le mot de passe" value={confirmPwd}
                onChange={e => setConfirmPwd(e.target.value)}
                placeholder="••••••••••••••••••••••"
                show={showConfirm} onToggleShow={() => setShowConfirm(v => !v)} last />
            </div>}

            {activeSection === 'preferences' && <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h2 className="text-base font-bold text-gray-900">Préférence</h2>
              </div>

              <div className="px-5 py-4 border-b border-gray-100">
                <p className="text-sm font-medium text-gray-800 mb-4">Notification</p>
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-700">Uniquement les alertes d'urgence</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">Recevez uniquement les alertes critiques</p>
                    </div>
                    <Toggle checked={notifUrgentOnly} onChange={setNotifUrgentOnly} />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-700">Tous les alertes</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">Inclut les alertes d'attention et d'information</p>
                    </div>
                    <Toggle checked={notifAllAlerts} onChange={setNotifAllAlerts} />
                  </div>
                </div>
              </div>

              <div className="px-5 py-4">
                <p className="text-sm font-medium text-gray-800 mb-4">Accessibilité</p>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-700">Mode sombre</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">Appliqué immédiatement sur cet appareil</p>
                  </div>
                  <Toggle checked={darkMode} onChange={setDarkMode} />
                </div>
              </div>
            </div>}

            {activeSection === 'security' && pwdError && <p className="text-xs text-red-500 -mt-2">{pwdError}</p>}
            {activeSection !== 'preferences' && error && <p className="text-xs text-red-500 -mt-2">Erreur lors de la sauvegarde.</p>}

            {activeSection !== 'preferences' && <div className="flex justify-end">
              <button
                onClick   = {handleSaveClick}
                disabled  = {saving || isLoading}
                className = "px-10 h-12 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>}
          </div>}

          {activeSection === 'profile' && <div className="mt-6 flex justify-end">
            <button
              onClick={handleSaveClick}
              disabled={saving || isLoading}
              className="h-12 rounded-xl bg-amber-500 px-10 text-sm font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-60"
            >
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>}
        </div>
      </div>

      {/* Workflow de sauvegarde globale rattaché */}
      <SaveConfirmModal
        isOpen={isConfirmSaveOpen}
        onClose={() => { setIsConfirmSaveOpen(false); setPendingPayload(null); }}
        onConfirm={handleConfirmSave}
        roleLabel={roleLabel}
      />

      <SaveSuccessModal
        isOpen={isSuccessSaveOpen}
        onClose={() => setIsSuccessSaveOpen(false)}
      />
    </div>
  )
}

export default ProfilePage
