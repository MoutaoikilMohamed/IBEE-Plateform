import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Workflow } from 'lucide-react'
import { login } from '../../api/auth'
import useAuthStore from '../../store/useAuthStore'

const TechnicianLoginPage = () => {
  const navigate = useNavigate()
  const setAuth = useAuthStore((state) => state.setAuth)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await login({ email, password })
      if (data.role !== 'technician') {
        setError("Cette interface est réservée aux techniciens.")
        return
      }
      setAuth(data)
      navigate('/technician', { replace: true })
    } catch (err) {
      setError(err.response?.data?.detail || 'Email ou mot de passe incorrect')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f7f2] px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-5xl grid overflow-hidden rounded-[28px] bg-white shadow-2xl lg:grid-cols-[1.05fr_0.95fr]">
        <section className="bg-[#0f1c33] p-8 text-white sm:p-12">
          <div className="mb-16 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#ff9700]">
              <Workflow className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">IBEE Technician</p>
              <h1 className="text-2xl font-black">Cockpit d'intégration IoT</h1>
            </div>
          </div>

          <div className="max-w-md">
            <p className="mb-4 text-sm font-bold uppercase tracking-[0.2em] text-orange-300">Accès réservé</p>
            <h2 className="text-4xl font-black leading-tight tracking-tight">
              Validation, mapping et supervision technique des flux ruche.
            </h2>
            <p className="mt-5 text-sm leading-7 text-slate-300">
              Cette interface est destinée aux techniciens qui vérifient les sources IoT,
              les adapters, les règles de validation et la synchronisation vers les Digital Twins.
            </p>
          </div>
        </section>

        <section className="p-8 sm:p-12">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-600">
            <ShieldCheck className="h-4 w-4" />
            Role requis : technician
          </div>

          <h2 className="text-3xl font-black text-gray-950">Connexion technicien</h2>
          <p className="mt-2 text-sm text-gray-400">
            Utilisez un compte créé avec le rôle technicien.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
            <label className="flex flex-col gap-2 text-sm font-semibold text-gray-600">
              E-mail
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                placeholder="technicien@ibee.ma"
                className="h-12 rounded-xl border border-gray-200 px-4 text-sm outline-none transition focus:border-orange-400"
              />
            </label>

            <label className="flex flex-col gap-2 text-sm font-semibold text-gray-600">
              Mot de passe
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                placeholder="********"
                className="h-12 rounded-xl border border-gray-200 px-4 text-sm outline-none transition focus:border-orange-400"
              />
            </label>

            {error && (
              <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 h-12 rounded-xl bg-[#ff9700] text-sm font-bold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Connexion...' : 'Accéder au cockpit'}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}

export default TechnicianLoginPage
