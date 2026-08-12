import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { resetPassword } from '../../api/auth'
import { formatApiError } from '../../api/errors'
import AuthButton from './components/AuthButton'
import AuthError from './components/AuthError'
import BackButton from './components/BackButton'
import { PasswordInput } from './components/AuthInput'
import SuccessCard from './components/SuccessCard'

const ResetPasswordPage = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (event) => {
    event.preventDefault()
    setError(null)

    if (!token) {
      setError('Le lien de réinitialisation est incomplet.')
      return
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.')
      return
    }
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }

    setLoading(true)
    try {
      await resetPassword(token, password)
      setDone(true)
    } catch (requestError) {
      setError(formatApiError(
        requestError,
        'Impossible de réinitialiser le mot de passe.',
      ))
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <SuccessCard title="Mot de passe modifié">
        <p className="text-sm leading-relaxed text-gray-500">
          Votre nouveau mot de passe est actif. Vous pouvez maintenant vous connecter.
        </p>
        <button
          type="button"
          onClick={() => navigate('/login', { replace: true })}
          className="mt-2 h-10 px-6 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors font-medium"
        >
          Retour à la connexion
        </button>
      </SuccessCard>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <BackButton onClick={() => navigate('/login')} />

      <div>
        <h1 className="mb-1 text-3xl font-extrabold tracking-tight text-gray-900">
          Nouveau mot de passe
        </h1>
        <p className="text-sm leading-relaxed text-gray-400">
          Choisissez un mot de passe d’au moins 8 caractères pour sécuriser votre compte.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <PasswordInput
          label="Nouveau mot de passe"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          required
        />
        <PasswordInput
          label="Confirmer le mot de passe"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          autoComplete="new-password"
          required
        />
        {!token && (
          <AuthError message="Le jeton est absent du lien de réinitialisation." />
        )}
        <AuthError message={error} />
        <AuthButton loading={loading} type="submit">
          {loading ? 'Modification en cours…' : 'Modifier le mot de passe'}
        </AuthButton>
      </form>
    </div>
  )
}

export default ResetPasswordPage
