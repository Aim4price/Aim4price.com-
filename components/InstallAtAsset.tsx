'use client';

import { useEffect, useState } from 'react';
import styles from './team/team.module.css';

export default function InstallAtAsset({ label = 'Install atASSET', primary = false }: { label?: string; primary?: boolean }) {
  const [installed, setInstalled] = useState(true);
  const [guidance, setGuidance] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
    const update = () => setInstalled(Boolean(window.atAssetInstalled || standalone.matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone));
    update();
    standalone.addEventListener('change', update);
    window.addEventListener('appinstalled', update);
    window.addEventListener('pageshow', update);
    return () => {
      standalone.removeEventListener('change', update);
      window.removeEventListener('appinstalled', update);
      window.removeEventListener('pageshow', update);
    };
  }, []);

  async function install() {
    const prompt = window.atAssetInstallPrompt;
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const instructions = appleMobile
      ? 'Open atASSET in Safari. Tap Share, then Add to Home Screen. If shown, turn on Open as Web App, then tap Add.'
      : /Android/.test(navigator.userAgent)
        ? 'In Chrome, open the browser menu and choose Install app or Add to Home screen.'
        : 'Open atASSET in Chrome or Edge and choose the install option in the address bar or browser menu.';
    if (!prompt) {
      setGuidance(instructions);
      return;
    }
    delete window.atAssetInstallPrompt;
    setPromptOpen(true);
    setGuidance('');
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      setGuidance(instructions);
    } finally {
      setPromptOpen(false);
    }
  }

  if (installed) return null;
  return <div>
    <button type="button" className={primary ? styles.primary : styles.button} disabled={promptOpen} onClick={install}>{label}</button>
    {guidance && <p role="status">{guidance}</p>}
  </div>;
}
