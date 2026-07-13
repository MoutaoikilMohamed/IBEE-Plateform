import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, MapPin, PlusCircle, Search, Trash2, Upload, X } from 'lucide-react';
import { resolveAssetUrl } from '../../../api/apiculteurs';

const REGIONS = [
  'Souss-Massa', 'Marrakech-Safi', 'Drâa-Tafilalet', 'Fès-Meknès',
  'Rabat-Salé-Kénitra', 'Béni Mellal-Khénifra', 'Casablanca-Settat',
  'Tanger-Tétouan-Al Hoceïma', 'L\'Oriental', 'Guelmim-Oued Noun',
  'Laâyoune-Sakia El Hamra', 'Dakhla-Oued Ed-Dahab',
];

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const MIN_PHOTO_SIZE = 2 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const LOCATION_CITIES = ['Agadir', 'Marrakech', 'Essaouira', 'Fès'];
const LOCATION_OPTIONS = {
  Agadir: [
    'Imouzzer des Ida-Outanane',
    'Taroudant / Oulad Teima',
    'Mesguina / Drarga',
    'Aourir / Tamraght',
    'Biougra / Chtouka Ait Baha',
  ],
  Marrakech: [
    'Tahanaout / Al Haouz',
    'Amizmiz / Lalla Takerkoust',
    'Chichaoua / Sidi Mokhtar',
    'Ourika / Setti Fatma',
  ],
  Essaouira: [
    'Had Draa / Ounagha',
    'Sidi Kaouki',
    'Tamanar / Ida Ou Gourd',
    'Moulay Bouzerktoun',
  ],
  Fès: [
    'Sefrou / Bhalil',
    'Moulay Yacoub',
    'Imouzzer Kandar',
    'Ain Chkef',
  ],
};

const LocationPickerDialog = ({ selected, onAdd, onClose }) => {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('Agadir');

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (LOCATION_OPTIONS[city] || []).filter((item) => !q || item.toLowerCase().includes(q));
  }, [city, query]);

  const addLocation = (location) => {
    onAdd(`${city}, ${location}`);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/20 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
          <Search className="h-5 w-5 text-gray-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Emplacement..."
            className="h-9 flex-1 text-sm text-gray-700 outline-none placeholder:text-gray-300"
            autoFocus
          />
          <button type="button" onClick={onClose} className="text-gray-300 hover:text-gray-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-4 px-4 py-4">
          {LOCATION_CITIES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCity(item)}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                city === item ? 'bg-gray-200 text-gray-900' : 'text-gray-900 hover:bg-gray-50'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="max-h-80 overflow-y-auto px-4 pb-4">
          {options.map((location) => {
            const fullLocation = `${city}, ${location}`;
            const exists = selected.includes(fullLocation);
            return (
              <button
                key={location}
                type="button"
                onClick={() => addLocation(location)}
                disabled={exists}
                className="flex w-full items-center gap-4 rounded-lg px-1 py-4 text-left text-base text-gray-900 transition-colors hover:bg-gray-50 disabled:opacity-40"
              >
                <MapPin className="h-4 w-4 text-gray-400" />
                <span className="flex-1">{location}</span>
                {exists && <span className="text-xs text-amber-500">Ajouté</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const ApiculteurFormModal = ({
  mode = 'add',
  initialData = null,
  apiculteur = null,
  onSubmit,
  onClose,
  isSubmitting,
  error,
}) => {
  const isEdit = mode === 'edit';
  const currentData = initialData ?? apiculteur;

  const [companyName,  setCompanyName]  = useState('');
  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [phone,        setPhone]        = useState('');
  const [region,       setRegion]       = useState('');
  const [city,         setCity]         = useState('');
  const [address,      setAddress]      = useState('');
  const [apiaryLocations, setApiaryLocations] = useState([]);
  const [hiveCount,    setHiveCount]    = useState(0);
  const [profilePhotoFile, setProfilePhotoFile] = useState(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (currentData) {
      setCompanyName(currentData.company_name ?? '');
      setEmail(currentData.email ?? '');
      setPhone(currentData.phone ?? '');
      setRegion(currentData.region ?? '');
      setCity(currentData.city ?? '');
      setAddress(currentData.address ?? '');
      setApiaryLocations(currentData.apiary_locations ?? []);
      setHiveCount(currentData.initial_hive_count ?? 0);
      setProfilePhotoUrl(currentData.profile_photo_url ?? null);
    }
  }, [currentData]);

  const previewUrl = useMemo(() => {
    if (profilePhotoFile) return URL.createObjectURL(profilePhotoFile);
    return resolveAssetUrl(profilePhotoUrl);
  }, [profilePhotoFile, profilePhotoUrl]);

  useEffect(() => () => {
    if (profilePhotoFile && previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [profilePhotoFile, previewUrl]);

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

  const addApiaryLocation = (location) => {
    setApiaryLocations((current) => (
      current.includes(location) ? current : [...current, location]
    ));
  };

  const removeApiaryLocation = (location) => {
    setApiaryLocations((current) => current.filter((item) => item !== location));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      company_name       : companyName,
      email,
      phone              : phone || null,
      region             : region || null,
      city               : city   || null,
      address            : address || null,
      apiary_locations   : apiaryLocations,
      initial_hive_count : Number(hiveCount),
      profile_picture_id : profilePhotoUrl ? currentData?.profile_picture_id ?? null : null,
      profile_photo_url  : profilePhotoUrl,
    };
    if (!isEdit) data.password = password;
    onSubmit(data, profilePhotoFile);
  };

  const inputCls = `w-full border border-gray-200 rounded-xl px-4 py-3 text-sm
    text-gray-800 placeholder:text-gray-300 bg-white
    focus:outline-none focus:border-amber-400 transition-colors`;

  const labelCls = 'text-sm font-medium text-gray-800 block mb-1.5';

  const valid = companyName.trim() && email.trim() && (!isEdit ? password.length >= 6 : true);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-y-auto max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-6 pb-5">
          <h2 className="text-lg font-bold text-gray-900">
            {isEdit ? 'Profil du Apiculteurs' : 'Ajouter un Apiculteur'}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-7 pb-7 flex flex-col gap-5">

          {/* Photo de profil */}
          <div className="flex items-center gap-5">
            <div className="w-16 h-16 rounded-full bg-gray-100 border border-gray-200
                            flex items-center justify-center text-gray-300 flex-shrink-0 overflow-hidden">
              {previewUrl ? (
                <img src={previewUrl} alt="Aperçu du profil" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-7 w-7" />
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-800 mb-0.5">Photo de profil</p>
              <p className="text-xs text-gray-400 mb-2">JPG, PNG ou WebP. Min 2KB, max 5MB.</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handlePhotoChange}
              />
              <div className="flex items-center gap-2">
                <button type="button"
                  onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 px-4 py-1.5 rounded-lg border border-gray-200
                           text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Télécharger
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={clearPhoto}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-red-100
                               text-xs font-medium text-red-500 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Retirer
                  </button>
                )}
              </div>
              {photoError && <p className="mt-2 text-xs text-red-500">{photoError}</p>}
            </div>
          </div>

          <div className="h-px bg-gray-100" />

          {/* Nom complet */}
          <div>
            <label className={labelCls}>Nom complet</label>
            <input type="text" value={companyName} onChange={e => setCompanyName(e.target.value)}
              placeholder="Agri40" required className={inputCls} />
          </div>

          {/* Email + Phone */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Adresse email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="agri40@exemple.com" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Numéro de téléphone</label>
              <input type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                placeholder="+212 600000000" className={inputCls} />
            </div>
          </div>

          {/* Password (create only) */}
          {!isEdit && (
            <div>
              <label className={labelCls}>Mot de passe</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                placeholder="Min. 6 caractères" required minLength={6} className={inputCls} />
            </div>
          )}

          {/* Section title */}
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-1">
              Localisation et Exploitation
            </h3>
            <div className="h-px bg-gray-100" />
          </div>

          {/* Région + Ville */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Région</label>
              <select value={region} onChange={e => setRegion(e.target.value)}
                className={inputCls + ' cursor-pointer'}>
                <option value="">Sélectionner...</option>
                {REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Ville / Commune</label>
              <input type="text" value={city} onChange={e => setCity(e.target.value)}
                placeholder="Agadir" className={inputCls} />
            </div>
          </div>

          {/* Emplacements des ruches */}
          <div>
            <label className={labelCls}>Adresse des emplacements de ruches</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setIsLocationPickerOpen(true)}
                className="flex h-11 items-center gap-2 rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Ajouter
                <PlusCircle className="h-4 w-4" />
              </button>
              {apiaryLocations.map((location) => (
                <span
                  key={location}
                  className="flex h-11 max-w-[210px] items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 text-sm text-gray-800"
                >
                  <span className="truncate">{location}</span>
                  <button
                    type="button"
                    onClick={() => removeApiaryLocation(location)}
                    className="text-gray-300 hover:text-red-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
            {apiaryLocations.length === 0 && (
              <p className="mt-2 text-xs text-gray-400">Ajoutez au moins un emplacement si les ruches sont réparties sur plusieurs zones.</p>
            )}
          </div>

          {/* Nombre de ruches initial */}
          <div>
            <label className={labelCls}>Nombre de ruches initial</label>
            <input type="number" min={0} value={hiveCount}
              onChange={e => setHiveCount(e.target.value)} className={inputCls} />
          </div>

          {/* Error */}
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-600">
              {error.response?.data?.detail ?? 'Une erreur est survenue'}
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="px-8 py-2.5 rounded-xl bg-gray-200 text-gray-600 text-sm
                         font-semibold hover:bg-gray-300 transition-colors">
              Annuler
            </button>
            <button type="submit" disabled={!valid || isSubmitting}
              className="px-8 py-2.5 rounded-xl text-white text-sm font-semibold
                         disabled:opacity-50 transition-opacity hover:opacity-90"
              style={{ backgroundColor: '#F5A623' }}>
              {isSubmitting ? 'Enregistrement…' : isEdit ? 'Modifier' : 'Créer'}
            </button>
          </div>
        </form>
      </div>

      {isLocationPickerOpen && (
        <LocationPickerDialog
          selected={apiaryLocations}
          onAdd={addApiaryLocation}
          onClose={() => setIsLocationPickerOpen(false)}
        />
      )}
    </div>
  );
};

export default ApiculteurFormModal;
