const FIELD_LABELS = {
  email: 'adresse e-mail',
  message: 'message',
  name: 'nom',
  new_password: 'mot de passe',
  password: 'mot de passe',
}

const validationMessage = (issue) => {
  if (!issue || typeof issue !== 'object') return null

  const field = Array.isArray(issue.loc) ? issue.loc.at(-1) : null
  const label = FIELD_LABELS[field] || field || 'champ'

  if (issue.type === 'string_too_short') {
    const minimum = issue.ctx?.min_length
    return minimum
      ? `Le ${label} doit contenir au moins ${minimum} caractères.`
      : `Le ${label} est trop court.`
  }
  if (issue.type === 'string_too_long') {
    const maximum = issue.ctx?.max_length
    return maximum
      ? `Le ${label} ne doit pas dépasser ${maximum} caractères.`
      : `Le ${label} est trop long.`
  }
  if (issue.type === 'value_error' && field === 'email') {
    return 'L’adresse e-mail saisie est invalide.'
  }
  if (typeof issue.msg === 'string') {
    return issue.msg.replace(/^Value error,\s*/i, '')
  }
  return null
}

export const formatErrorDetail = (detail) => {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const messages = detail.map(validationMessage).filter(Boolean)
    return messages.length ? messages.join(' ') : null
  }
  return validationMessage(detail)
}

export const formatApiError = (error, fallback) => {
  const detailMessage = formatErrorDetail(error?.response?.data?.detail)
  if (detailMessage) return detailMessage
  if (error?.request && !error?.response) {
    return 'Le serveur I-BEE est momentanément inaccessible.'
  }
  return fallback
}
