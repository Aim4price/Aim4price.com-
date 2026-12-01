const symbols = {
  details: <>
    <path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7" />
    <path d="m10 11 7.8-7.8a2.1 2.1 0 0 1 3 3L13 14l-4 1z" />
  </>,
  paperwork: <>
    <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
    <rect x="8" y="2" width="8" height="4" rx="1.5" />
    <path d="m8 13 2.5 2.5L16 10" />
  </>,
  documents: <>
    <path d="M3 7V5a2 2 0 0 1 2-2h4l2.5 3H19a2 2 0 0 1 2 2v1" />
    <rect x="2" y="8" width="20" height="13" rx="2" />
    <path d="m8 20 6-6 6 6" />
    <circle cx="7" cy="12.5" r="1" fill="currentColor" stroke="none" />
  </>,
};

export default function AssetUpdateSectionIcon({ section, className }: { section: keyof typeof symbols; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {symbols[section]}
    </svg>
  );
}
