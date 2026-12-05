'use client';

import { useEffect, useState } from 'react';

export default function ValuationSavedNotice({ assetId }: { assetId?: string }) {
  const [register, setRegister] = useState('');
  useEffect(() => {
    if (!assetId) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem('valuation-saved-asset') || 'null');
      if (saved?.assetId !== assetId || typeof saved.registerName !== 'string') return;
      sessionStorage.removeItem('valuation-saved-asset');
      setRegister(saved.registerName);
    } catch { /* A receipt is optional when storage is unavailable. */ }
  }, [assetId]);
  useEffect(() => {
    if (!register) return;
    const timer = window.setTimeout(() => setRegister(''), 6500);
    return () => clearTimeout(timer);
  }, [register]);
  return register ? <div role="status" className="valuation-save-notice"><span aria-hidden="true">✓</span> Asset saved to {register}</div> : null;
}
