const symbols = {
  finance: <>
    <path d="m2.5 8 9.5-5.5L21.5 8H2.5Z" />
    <path d="M5 11v6m7-6v6m7-6v6M3 21h18" />
  </>,
  insurance: <>
    <path d="M12 2.5 20.5 6v5.6c0 4.7-3.5 8.1-8.5 10-5-1.9-8.5-5.3-8.5-10V6z" />
    <path d="m8.25 11.75 2.5 2.5 5-5" />
  </>,
  license: <>
    <rect x="2" y="4.5" width="20" height="15" rx="2.5" />
    <circle cx="7.5" cy="10" r="1.5" />
    <path d="M4.75 15.5c.6-2.5 4.9-2.5 5.5 0M13.5 9.5h5M13.5 14h3.5" />
  </>,
  accounting: <>
    <rect x="4.5" y="2" width="15" height="20" rx="2.5" />
    <path d="M8 6h8v3.5H8zM8.5 13.5H10m4 0h1.5m-7 4.5H10m4 0h1.5" />
  </>,
  details: <>
    <path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7" />
    <path d="m10 11 7.8-7.8a2.1 2.1 0 0 1 3 3L13 14l-4 1z" />
  </>,
  paperwork: <>
    <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
    <rect x="8" y="2" width="8" height="4" rx="1.5" />
    <path d="m8 13 2.5 2.5L16 10" />
  </>,
  settings: <>
    <path d="M5 3v8m0 4v6M12 3v3m0 4v11M19 3v12m0 4v2" />
    <circle cx="5" cy="13" r="2" /><circle cx="12" cy="8" r="2" /><circle cx="19" cy="17" r="2" />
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
