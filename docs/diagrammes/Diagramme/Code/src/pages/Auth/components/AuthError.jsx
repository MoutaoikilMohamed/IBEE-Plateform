// src/pages/Auth/components/AuthError.jsx
import React from 'react'
import { AlertCircle } from 'lucide-react'
import { formatErrorDetail } from '../../../api/errors'

const AuthError = ({ message }) => {
  const safeMessage = formatErrorDetail(message)
    || (message ? 'Une erreur inattendue est survenue.' : null)
  if (!safeMessage) return null
  return (
    <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5">
      <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
      <p className="text-xs text-red-600">{safeMessage}</p>
    </div>
  )
}

export default AuthError
