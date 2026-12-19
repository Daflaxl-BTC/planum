import { statusStyle } from './ui.jsx'

const LABEL = { good: 'gut versorgt', needs: 'bald fällig', urgent: 'braucht Pflege' }

export default function StatusDot({ status = 'good', size = 'md' }) {
  const sizes = { sm: 'w-2 h-2', md: 'w-3 h-3', lg: 'w-3.5 h-3.5' }
  return <span className={`inline-block rounded-full ring-4 ring-paper-50 ${sizes[size]} ${statusStyle(status).dot}`} role="img" aria-label={`Status: ${LABEL[status] ?? status}`} />
}
