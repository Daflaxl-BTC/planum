// Marke und Sticker als Vektorzeichnungen (Richtung E6 Nachtwald).

export function Mark({ className = 'w-10 h-10', tone = 'dark' }) {
  const bg = tone === 'dark' ? '#22302A' : '#F6F1E6'
  const fg = tone === 'dark' ? '#F6F1E6' : '#22302A'
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill={bg} />
      <path d="M24 37V22" stroke={fg} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M24 26c-7.5-.5-10.5-4.5-10.5-10.5 6.5 0 10.5 3.5 10.5 10.500Z" fill={fg} />
      <path d="M24 22c0-6 3.2-9.5 9.5-10 .4 6-2.8 9.6-9.5 10Z" fill="#CB7748" />
    </svg>
  )
}

export function Wordmark({ className = '', tone = 'dark' }) {
  const c = tone === 'dark' ? 'text-forest-900' : 'text-paper-50'
  return (
    <span className={`font-display tracking-tight ${c} ${className}`}>
      Planum<span className="opacity-60">Plants</span>
    </span>
  )
}

// Profil-Sticker: Kreis Ø 40 mm
export function ProfileSticker({ className = 'w-24 h-24' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill="#22302A" />
      <circle cx="50" cy="50" r="41" fill="none" stroke="#95A27E" strokeOpacity=".35" strokeWidth="1" />
      <path d="M50 74V46" stroke="#F6F1E6" strokeWidth="3" strokeLinecap="round" />
      <path d="M50 54c-13-1-18.5-8-18.5-18.500C43 35.5 50 41.5 50 54Z" fill="#F6F1E6" />
      <path d="M50 46c0-10.5 5.6-16.6 16.6-17.5.7 10.5-4.9 16.8-16.6 17.500Z" fill="#95A27E" />
    </svg>
  )
}

// Gieß-Sticker: Tropfen 32 × 40 mm
export function WaterSticker({ className = 'w-20 h-24' }) {
  return (
    <svg viewBox="0 0 80 100" className={className} aria-hidden="true">
      <path d="M40 3C40 3 6 42 6 64a34 34 0 0 0 68 0C74 42 40 3 40 3Z" fill="#22302A" />
      <path d="M40 40c0 0-12 14.5-12 23a12 12 0 0 0 24 0c0-8.5-12-23-12-23Z" fill="#7DAFC6" />
      <path d="M35 63a5.5 5.5 0 0 0 5.5 5.5" stroke="#F6F1E6" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

// Tap-Geste: Telefon nähert sich dem Sticker, Ringe pulsieren.
export function TapScene({ kind = 'profile', className = '' }) {
  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      <span className="absolute w-28 h-28 rounded-full border-2 border-forest-800/25 animate-ring" />
      <span className="absolute w-28 h-28 rounded-full border-2 border-forest-800/25 animate-ring" style={{ animationDelay: '.6s' }} />
      {kind === 'water' ? <WaterSticker className="w-20 h-24 relative" /> : <ProfileSticker className="w-24 h-24 relative" />}
    </div>
  )
}
