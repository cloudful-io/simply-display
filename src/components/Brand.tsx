/** The app icon (src/app/icon.svg), drawn inline for the homepage and owner headers. */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="12" fill="#111" />
      <rect x="10" y="14" width="44" height="32" rx="4" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="24" cy="26" r="4" fill="#fbbf24" />
      <path d="M14 42l12-10 8 7 6-5 10 8z" fill="#60a5fa" />
      <rect x="26" y="50" width="12" height="4" rx="2" fill="#fff" />
    </svg>
  )
}
