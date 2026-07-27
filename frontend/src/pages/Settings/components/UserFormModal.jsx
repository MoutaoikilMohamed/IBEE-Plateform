import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, EyeOff, Trash2, UserRound, X } from 'lucide-react';
import { resolveAssetUrl } from '../../../api/apiculteurs';
import { formatApiError } from '../../../api/errors';
import UserConfirmDialog from './UserConfirmDialog';
import UserRoleChangeConfirm from './UserRoleChangeConfirm';
import UserSuccessDialog from './UserSuccessDialog';

const ROLE_LABELS = {
  user      : 'Utilisateur',
  technician: 'Technicien',
  supervisor: 'Superviseur',
  admin     : 'Admin',
  superuser : 'Super Admin',
};

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const MIN_PHOTO_SIZE = 2 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const UserFormModal = ({
  user,           // existing user object when editing
  allowedRoles,
  apiculteurs,    // array of { id, company_name }
  onSubmit,
  onDelete,
  onClose,
  isSubmitting,
  error,
}) => {
  const isEdit = Boolean(user);

  // Form Fields State
  const [email,          setEmail]         = useState('');
  const [password,       setPassword]      = useState('');
  const [fullName,       setFullName]      = useState('');
  const [phone,          setPhone]         = useState('');
  const [location,       setLocation]      = useState('');
  const [role,           setRole]          = useState(allowedRoles?.[0] ?? 'user');
  const [apiculteurId,   setApiculteurId]  = useState('');
  const [showPassword,   setShowPassword]  = useState(false);
  const [profilePhotoFile, setProfilePhotoFile] = useState(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const fileInputRef = useRef(null);

  // Sub-modals workflow states
  const [showConfirmSave, setShowConfirmSave] = useState(false);
  const [showConfirmDiscard, setShowConfirmDiscard] = useState(false);
  const [showRoleConfirm, setShowRoleConfirm] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  // Sync fields whenever the user prop changes
  useEffect(() => {
    setEmail(user?.email        ?? '');
    setPassword('');
    setFullName(user?.full_name ?? '');
    setPhone(user?.phone        ?? '');
    setLocation(user?.location  ?? '');
    setRole(user?.role ?? allowedRoles?.[0] ?? 'user');
    setApiculteurId(user?.apiculteur_id ? String(user.apiculteur_id) : '');
    setProfilePhotoFile(null);
    setProfilePhotoUrl(user?.profile_photo_url ?? null);
  }, [user]);

  const previewUrl = useMemo(() => {
    if (profilePhotoFile) return URL.createObjectURL(profilePhotoFile);
    return resolveAssetUrl(profilePhotoUrl);
  }, [profilePhotoFile, profilePhotoUrl]);

  useEffect(() => () => {
    if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0];
    setPhotoError('');
    if (!file) return;

    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      setPhotoError('Format invalide. Utilisez JPG, PNG ou WebP.');
      event.target.value = '';
      return;
    }
    if (file.size < MIN_PHOTO_SIZE) {
      setPhotoError('Image trop petite.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setPhotoError('Image trop volumineuse. Taille maximale : 5MB.');
      event.target.value = '';
      return;
    }

    setProfilePhotoFile(file);
  };

  const clearPhoto = () => {
    setProfilePhotoFile(null);
    setProfilePhotoUrl(null);
    setPhotoError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Check if form has dirty/changed data compared to original user values
  const hasUnsavedChanges = () => {
    const origEmail = user?.email ?? '';
    const origFullName = user?.full_name ?? '';
    const origPhone = user?.phone ?? '';
    const origLocation = user?.location ?? '';
    const origRole = user?.role ?? allowedRoles?.[0] ?? 'user';
    const origApiculteurId = user?.apiculteur_id ? String(user.apiculteur_id) : '';
    const origProfilePhotoUrl = user?.profile_photo_url ?? null;

    return (
      email !== origEmail ||
      password !== '' ||
      fullName !== origFullName ||
      phone !== origPhone ||
      location !== origLocation ||
      role !== origRole ||
      apiculteurId !== origApiculteurId ||
      profilePhotoFile !== null ||
      profilePhotoUrl !== origProfilePhotoUrl
    );
  };

  // Handle Safe Closing (Trigger Discard Dialog if changes present)
  const handleCancelAttempt = () => {
    if (hasUnsavedChanges()) {
      setShowConfirmDiscard(true);
    } else {
      onClose();
    }
  };

  const needsApiculteur = role !== 'superuser' && Boolean(apiculteurs?.length);

  // Submit flow
  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (isEdit) {
      if (role !== (user?.role ?? allowedRoles?.[0] ?? 'user')) {
        setShowRoleConfirm(true);
        return;
      }
      setShowConfirmSave(true);
    } else {
      executeSubmit();
    }
  };

  const executeSubmit = async () => {
    const data = {
      email,
      role,
      full_name : fullName  || null,
      phone     : phone     || null,
      location  : location  || null,
      profile_picture_id : profilePhotoUrl ? user?.profile_picture_id ?? null : null,
      profile_photo_url  : profilePhotoUrl,
    };

    if (needsApiculteur && apiculteurId) {
      data.apiculteur_id = Number(apiculteurId);
    } else if (role === 'superuser') {
      data.apiculteur_id = null;
    }

    if (password) data.password = password;

    try {
      await onSubmit(data, profilePhotoFile);
      setShowConfirmSave(false);
      setShowRoleConfirm(false);
      setShowSuccess(true);
    } catch {
      setShowConfirmSave(false);
      setShowRoleConfirm(false);
    }
  };

  const passwordOk = isEdit
    ? !password || password.length >= 6
    : password.trim().length >= 6;

  const apiculteurOk = !needsApiculteur || Boolean(apiculteurId);
  const valid = email.trim() && passwordOk && apiculteurOk;
  const errorMessage = error
    ? formatApiError(error, 'Impossible d\u2019enregistrer ce compte. Réessayez.')
    : null;
  const createdAt = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('fr-FR')
    : new Date().toLocaleDateString('fr-FR');

  const inputCls = `h-11 w-full rounded-lg border border-gray-100 bg-white px-4 text-sm
    text-gray-800 placeholder:text-gray-300 outline-none transition-colors focus:border-amber-400`;

  const labelCls = 'mb-2 block text-sm font-medium text-gray-900';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) handleCancelAttempt(); }}
    >
      <div className="relative flex max-h-[94vh] w-full max-w-[500px] flex-col overflow-hidden rounded-[20px] bg-white shadow-2xl">

        {/* ========================================================================= */}
        {/* INTERMEDIATE DIALOG: Confirm Modification (image_ede341.png) */}
        {/* ========================================================================= */}
        {showConfirmSave && (
          <UserConfirmDialog
            title="Confirmer la modification"
            body="Souhaitez-vous vraiment appliquer ces nouveaux paramètres pour ce profil ?"
            confirmLabel="Confirmer"
            onCancel={() => setShowConfirmSave(false)}
            onConfirm={executeSubmit}
            isSubmitting={isSubmitting}
          />
        )}

        {showRoleConfirm && (
          <UserRoleChangeConfirm
            role={role}
            onCancel={() => setShowRoleConfirm(false)}
            onConfirm={executeSubmit}
            isSubmitting={isSubmitting}
          />
        )}

        {showSuccess && (
          <UserSuccessDialog
            message={isEdit ? 'Modification enregistrée.' : 'Création enregistrée.'}
            onClose={onClose}
          />
        )}

        {/* ========================================================================= */}
        {/* INTERMEDIATE DIALOG: Abandon Modifications (image_ede376.png) */}
        {/* ========================================================================= */}
        {showConfirmDiscard && (
          <UserConfirmDialog
            title="Abandonner les modifications ?"
            body={<>Vous avez des modifications non enregistrées.<br />Voulez-vous vraiment annuler</>}
            confirmLabel="Abandonner"
            confirmTone="red"
            onCancel={() => setShowConfirmDiscard(false)}
            onConfirm={onClose}
          />
        )}

        {/* ========================================================================= */}
        {/* MAIN FORM VIEW */}
        {/* ========================================================================= */}
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-5">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Information de utilisateur</h2>
            <p className="mt-1 text-xs text-gray-400">Gérez le rôle</p>
          </div>
          <button
            type="button"
            onClick={handleCancelAttempt}
            className="text-gray-300 transition-colors hover:text-gray-500"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5 overflow-y-auto px-16 py-6">
          <div className="relative mx-auto">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-green-200 bg-white text-gray-300">
              {previewUrl ? (
                <img src={previewUrl} alt="Photo de profil" className="h-full w-full object-cover" />
              ) : (
                <UserRound className="h-11 w-11" />
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handlePhotoChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-1 right-1 flex h-7 w-7 items-center justify-center rounded-full border border-gray-100 bg-white text-gray-500 shadow-sm"
              title="Photo utilisateur"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            {previewUrl && (
              <button
                type="button"
                onClick={clearPhoto}
                className="absolute -left-28 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-500 transition-colors hover:bg-red-100"
                title="Retirer la photo"
              >
                <X className="h-5 w-5" />
              </button>
            )}
            {isEdit && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(user)}
                className="absolute -right-28 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-500 transition-colors hover:bg-red-100"
                title="Supprimer"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            )}
          </div>
          {photoError && <p className="-mt-3 text-center text-xs text-red-500">{photoError}</p>}

          <div>
            <label className={labelCls}>Nom & Prénom</label>
            <input
              type="text"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="Nom & prénom"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Adress e-mail</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Exemple@mail.com"
              required
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Mot de passe</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="****************"
                required={!isEdit}
                minLength={password ? 6 : undefined}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              >
                <EyeOff className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <label className={labelCls}>Téléphone</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+212 600000000"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Emplacement</label>
            <input
              type="text"
              value={location}
              onChange={e => setLocation(e.target.value)}
              placeholder="Agadir, Souss-Massa"
              className={inputCls}
            />
          </div>

          {isEdit && (
            <div>
              <label className={labelCls}>Date de creation</label>
              <input
                type="text"
                value={createdAt}
                readOnly
                className={`${inputCls} text-gray-400`}
              />
            </div>
          )}

          {needsApiculteur && (
            <div>
              <label className={labelCls}>Entreprise</label>
              <select
                value={apiculteurId}
                onChange={e => setApiculteurId(e.target.value)}
                required
                className={`${inputCls} cursor-pointer`}
              >
                <option value="">Choisir une entreprise</option>
                {apiculteurs.map(a => (
                  <option key={a.id} value={String(a.id)}>
                    {a.company_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className={labelCls}>Rôle</label>
            <select
              value={role}
              onChange={e => setRole(e.target.value)}
              className={`${inputCls} cursor-pointer`}
            >
              {allowedRoles.map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>

          {/* API error */}
          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-600">
              {errorMessage}
            </div>
          )}

          {/* Actions */}
          <div className="-mx-12 mt-3 flex gap-10 border-t border-gray-100 px-12 pt-4">
            <button
              type="button"
              onClick={handleCancelAttempt}
              className="h-10 flex-1 rounded-lg bg-gray-400 text-xs font-semibold text-white transition-colors hover:bg-gray-500"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={!valid || isSubmitting}
              className="h-10 flex-1 rounded-lg text-xs font-semibold text-white transition-opacity disabled:opacity-50"
              style={{ backgroundColor: '#F5A623' }}
            >
              {isSubmitting
                ? 'Enregistrement…'
                : isEdit ? 'Modifier' : 'Ajouter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserFormModal;
