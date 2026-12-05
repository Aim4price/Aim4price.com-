'use client';

import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import {
  WEBSITE_DESIGN_WIDTH, WEBSITE_DESIGN_HEIGHT, WEBSITE_MIN_MANUAL_SCALE,
  WEBSITE_MAX_MANUAL_SCALE, WEBSITE_SCALE_STEP, WEBSITE_PREFERENCE_KEY,
  WEBSITE_OVERLAY_ROOT_ID, WEBSITE_LANDSCAPE_BYPASS_KEY, calculateWebsiteScale,
  stepWebsiteScale, isNativeWorkspace,
  type WebsitePreference,
} from '../lib/website-canvas';
import { listenToMediaQuery, observePhoneGeometry, phoneNeedsLandscape } from '../lib/website-phone';
import styles from './SiteWorkspaceZoom.module.css';
import { WebsiteCanvasContext } from './WebsitePortal';
import { AppViewportBackground } from './AppPatternBackground';

function availableUnzoomedWidth(coarsePointer: boolean): number {
  // Touch browsers and device emulation must fit the layout viewport. The outer
  // window can still be desktop-sized; clientWidth is stable during pinch zoom.
  if (coarsePointer) return Math.max(1, document.documentElement.clientWidth);
  // Browser zoom changes innerWidth, but must not cause Aim4price to cancel
  // the user's magnification. outerWidth remains stable across browser zoom.
  // The scrollbar belongs to viewport mechanics, not the desktop composition.
  const width = window.outerWidth > 0 ? window.outerWidth : window.innerWidth;
  return Math.max(1, width - Math.max(0, window.innerWidth - document.documentElement.getBoundingClientRect().width));
}

function syncOverlayWidth(overlay: HTMLElement) {
  const style = getComputedStyle(overlay);
  const padding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  overlay.style.setProperty('--website-dialog-reference-width', `${WEBSITE_DESIGN_WIDTH - padding}px`);
}

export default function SiteWorkspaceZoom({ children, footer, operational }: {
  children: ReactNode;
  footer: ReactNode;
  operational: ReactNode;
}) {
  const pathname = usePathname() || '/';
  const native = isNativeWorkspace(pathname);
  const canvasRef = useRef<HTMLDivElement>(null);
  const landscapeDialogRef = useRef<HTMLElement>(null);
  const zoomDialogRef = useRef<HTMLDialogElement>(null);
  const [showZoom, setShowZoom] = useState(false);
  const landscapeBypassRef = useRef(false);
  const syncOverlayWidths = useCallback(() => {
    canvasRef.current?.querySelectorAll<HTMLElement>('[data-website-overlay]').forEach(syncOverlayWidth);
  }, []);
  const [preference, setPreference] = useState<WebsitePreference>({ mode: 'auto' });
  const [automaticScale, setAutomaticScale] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [controlHost, setControlHost] = useState<HTMLElement | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [showLandscapeEntry, setShowLandscapeEntry] = useState(false);
  const scale = preference.mode === 'manual' ? preference.scale : automaticScale;

  useLayoutEffect(() => {
    if (native) return;
    // Manual adjustments last only for this visit; never restore a stale device size.
    setPreference({ mode: 'auto' });
    try { localStorage.removeItem(WEBSITE_PREFERENCE_KEY); } catch { /* Storage is optional. */ }
    const coarsePointer = window.matchMedia('(hover: none) and (pointer: coarse)');
    const syncAutomaticScale = () => setAutomaticScale(calculateWebsiteScale(availableUnzoomedWidth(coarsePointer.matches)));
    const resetForVisit = () => {
      setPreference({ mode: 'auto' });
      setShowZoom(false);
      syncAutomaticScale();
    };
    window.addEventListener('pageshow', resetForVisit);
    syncAutomaticScale();
    setLoaded(true);
    window.addEventListener('resize', syncAutomaticScale);
    window.addEventListener('orientationchange', syncAutomaticScale);
    const stopMedia = listenToMediaQuery(coarsePointer, syncAutomaticScale);
    return () => {
      window.removeEventListener('pageshow', resetForVisit);
      window.removeEventListener('resize', syncAutomaticScale);
      window.removeEventListener('orientationchange', syncAutomaticScale);
      stopMedia();
    };
  }, [native]);

  useLayoutEffect(() => {
    if (native) {
      setShowLandscapeEntry(false);
      return;
    }

    try { landscapeBypassRef.current = sessionStorage.getItem(WEBSITE_LANDSCAPE_BYPASS_KEY) === 'portrait'; }
    catch { /* Preserve the in-memory choice when storage is blocked. */ }

    const coarsePointer = window.matchMedia('(any-pointer: coarse)');
    const syncLandscapeEntry = () => {
      setShowLandscapeEntry(!landscapeBypassRef.current && phoneNeedsLandscape(coarsePointer));
    };
    return observePhoneGeometry(coarsePointer, syncLandscapeEntry);
  }, [native]);

  // Restore interaction in the same commit that removes the rotation prompt.
  // A passive cleanup can leave a visible canvas inert for an extra frame.
  useLayoutEffect(() => {
    if (!showLandscapeEntry || native) return;
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const canvas = canvasRef.current;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    canvas?.setAttribute('inert', '');
    landscapeDialogRef.current?.focus({ preventScroll: true });

    return () => {
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      canvas?.removeAttribute('inert');
    };
  }, [native, showLandscapeEntry]);

  useEffect(() => {
    if (!showZoom || native) return;
    const previousFocus = document.activeElement;
    zoomDialogRef.current?.showModal();
    return () => {
      if (previousFocus instanceof HTMLElement) queueMicrotask(() => previousFocus.focus({ preventScroll: true }));
    };
  }, [showZoom, native]);

  useLayoutEffect(() => {
    if (native) return;
    const syncCanvasOrigin = () => {
      const canvas = canvasRef.current;
      if (canvas) canvas.style.setProperty('--website-canvas-left', `${canvas.getBoundingClientRect().left / scale}px`);
    };
    const syncViewport = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      canvasRef.current?.style.setProperty('--website-visible-height', `${height / scale}px`);
      canvasRef.current?.style.setProperty('--website-visible-width', `${document.documentElement.getBoundingClientRect().width / scale}px`);
      syncCanvasOrigin();
      syncOverlayWidths();
      window.dispatchEvent(new Event('aim4price:canvas-geometry'));
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('scroll', syncCanvasOrigin, { passive: true });
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('scroll', syncCanvasOrigin);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, [native, scale, syncOverlayWidths]);

  useLayoutEffect(() => {
    setControlHost(null);
    const canvas = canvasRef.current;
    if (native || !canvas) return;
    const bindControls = () => {
      syncOverlayWidths();
      const header = canvas.querySelector('a[aria-label="Go to atASSET home"]')?.closest('header');
      const zoomHost = canvas.querySelector('[data-admin-zoom-host]') ?? header?.querySelector('[data-website-zoom-host]');
      setControlHost(zoomHost instanceof HTMLElement ? zoomHost : null);
    };
    bindControls();
    const portal = document.getElementById(WEBSITE_OVERLAY_ROOT_ID);
    const observer = new MutationObserver(records => {
      // Changes inside a dialog cannot replace the page header. Size only newly mounted overlays.
      if (!portal || records.some(record => !portal.contains(record.target))) {
        bindControls();
        return;
      }
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || !portal.contains(node)) continue;
          if (node.hasAttribute('data-website-overlay')) syncOverlayWidth(node);
          node.querySelectorAll<HTMLElement>('[data-website-overlay]').forEach(syncOverlayWidth);
        }
      }
    });
    // A streamed header may still be hydrating when the canvas mounts.
    // Wait for its host marker before inserting portal children into it.
    observer.observe(canvas, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-website-zoom-host'] });
    return () => observer.disconnect();
  }, [native, pathname, syncOverlayWidths]);

  const changeScale = useCallback((delta: number) => {
    setShowIntro(false);
    setShowZoom(true);
    setPreference((current) => ({
      mode: 'manual',
      scale: stepWebsiteScale(current.mode === 'manual' ? current.scale : automaticScale, delta),
    }));
  }, [automaticScale]);

  const continueInPortrait = useCallback(() => {
    landscapeBypassRef.current = true;
    setShowLandscapeEntry(false);
    try { sessionStorage.setItem(WEBSITE_LANDSCAPE_BYPASS_KEY, 'portrait'); }
    catch { /* The escape hatch remains available even when storage is blocked. */ }
  }, []);

  useEffect(() => {
    setShowIntro(false);
    if (native || pathname !== '/' || !controlHost || !loaded) return;
    const key = `${WEBSITE_PREFERENCE_KEY}.intro`;
    try { if (localStorage.getItem(key) === 'seen') return; } catch { /* Storage is optional. */ }
    let hideTimer: ReturnType<typeof setTimeout>;
    const timer = setTimeout(() => {
      setShowIntro(true);
      try { localStorage.setItem(key, 'seen'); } catch { /* The hint may repeat next visit. */ }
      hideTimer = setTimeout(() => setShowIntro(false), 5200);
    }, 900);
    return () => { clearTimeout(timer); clearTimeout(hideTimer); };
  }, [native, pathname, controlHost, loaded]);


  if (native) {
    // Preserve the original root structure and footer/tracker ordering for
    // operational and device-native routes. No website variables reach them.
    return <><div className={styles.root}>{children}</div>{operational}{footer}</>;
  }

  const canvasStyle = {
    width: WEBSITE_DESIGN_WIDTH,
    zoom: scale,
    '--website-scale': scale,
    '--website-design-width': `${WEBSITE_DESIGN_WIDTH}px`,
    '--website-dialog-reference-width': `${WEBSITE_DESIGN_WIDTH}px`,
    '--website-design-height': `${WEBSITE_DESIGN_HEIGHT}px`,
    '--website-design-vw': `${WEBSITE_DESIGN_WIDTH / 100}px`,
    '--website-design-vh': `${WEBSITE_DESIGN_HEIGHT / 100}px`,
    '--website-visible-height': `${WEBSITE_DESIGN_HEIGHT}px`,
  } as CSSProperties;
  const percentage = Math.round(scale * 100);
  const controls = (
    <div className={`${styles.controls} ${showIntro ? styles.controlsIntro : ''}`} role="toolbar" aria-label="atASSET page size controls"
      data-site-workspace-zoom-controls data-zoom-preference={preference.mode}>
      <button type="button" className={styles.zoomButton} onClick={() => changeScale(-WEBSITE_SCALE_STEP)}
        disabled={scale <= WEBSITE_MIN_MANUAL_SCALE} aria-haspopup="dialog" aria-expanded={showZoom} aria-label="Zoom out" data-tooltip="Zoom out">−</button>
      <button type="button" className={styles.zoomValue} onClick={() => { setShowIntro(false); setPreference({ mode: 'auto' }); setShowZoom(true); }}
        aria-label={`${preference.mode === 'auto' ? 'Automatic page size' : 'Page size'} ${percentage} percent. Return to automatic sizing.`}
        title={preference.mode === 'auto' ? 'Page size is automatic' : 'Return to automatic page size'}>{percentage}%</button>
      <button type="button" className={styles.zoomButton} onClick={() => changeScale(WEBSITE_SCALE_STEP)}
        disabled={scale >= WEBSITE_MAX_MANUAL_SCALE} aria-haspopup="dialog" aria-expanded={showZoom} aria-label="Zoom in" data-tooltip="Zoom in">+</button>
      {showIntro ? <span className={styles.introNote} role="status">Page size adjusts automatically. Use − or + if needed.</span> : null}
    </div>
  );

  const landscapeEntry = showLandscapeEntry && typeof document !== 'undefined' ? createPortal(
    <section
      ref={landscapeDialogRef}
      className={styles.landscapeGate}
      role="dialog"
      aria-modal="true"
      aria-labelledby="aim4price-landscape-title"
      aria-describedby="aim4price-landscape-description"
      tabIndex={-1}
      data-mobile-landscape-entry
    >
      <div className={styles.landscapeBackdropPattern} aria-hidden="true" />
      <div className={styles.landscapePanel}>
        <div data-modal-close-row style={{ justifyContent: 'flex-end' }}>
          <button type="button" data-modal-close="true" aria-label="Close rotation prompt and continue in portrait" onClick={continueInPortrait} />
        </div>
        <Image
          src="/brand/atasset-icon.png"
          alt="atASSET"
          width={660}
          height={515}
          priority
          className={styles.landscapeLogo}
        />
        <h2 id="aim4price-landscape-title" className={styles.landscapeTitle}>Turn screen sideways</h2>
        <p id="aim4price-landscape-description" className={styles.landscapeDescription}>
          We’re proud to pack atASSET with detailed asset data. For the best experience, turn your phone sideways to give tables, reports and tools more room. The site will open automatically.
        </p>

        <div className={styles.landscapeRotateStage} aria-hidden="true">
          <svg className={styles.landscapeRotateArrow} viewBox="0 0 180 118" focusable="false">
            <g transform="translate(180 0) scale(-1 1)">
              <path d="M46 82C49 43 84 24 118 34C134 39 145 50 151 64" />
              <path d="M139 58L152 66L158 51" />
            </g>
          </svg>
          <div className={styles.landscapePhone}>
            <span className={styles.landscapePhoneSpeaker} />
            <span className={styles.landscapePhoneScreen}>
              <span />
              <span />
              <span />
            </span>
          </div>
        </div>

        <p className={styles.landscapeInstruction}>Rotate to continue</p>
        <button type="button" className={styles.portraitBypass} onClick={continueInPortrait}>
          Continue in portrait
        </button>
      </div>
    </section>,
    document.body,
  ) : null;

  return <WebsiteCanvasContext.Provider value={true}>
    <div className={styles.viewport} data-website-viewport>
      <AppViewportBackground />
      <div ref={canvasRef} className={styles.canvas} style={canvasStyle}
        data-website-canvas data-website-scale={scale}>
        {children}
        {operational}
        {footer}
        <div id={WEBSITE_OVERLAY_ROOT_ID}>
          {showZoom ? <dialog ref={zoomDialogRef} className={styles.zoomDialog}
            aria-labelledby="website-zoom-title" onCancel={() => setShowZoom(false)}
            onClick={(event) => { if (event.target === event.currentTarget) setShowZoom(false); }}>
            <div className={styles.zoomPanel}>
              <div className={styles.zoomHeading}>
                <h2 id="website-zoom-title">Page size</h2>
                <button type="button" className={styles.zoomClose} data-modal-close="true" aria-label="Close page size" onClick={() => setShowZoom(false)}>×</button>
              </div>
              <label className={styles.sliderLabel} htmlFor="website-zoom-slider">Adjust page size</label>
              <div className={styles.zoomStepper} role="group" aria-label="Adjust page size">
                <button type="button" className={styles.stepButton} onClick={() => changeScale(-WEBSITE_SCALE_STEP)}
                  disabled={scale <= WEBSITE_MIN_MANUAL_SCALE} aria-label="Decrease page size">−</button>
                <output className={styles.zoomReadout} aria-live="polite">{percentage}%</output>
                <button type="button" className={styles.stepButton} onClick={() => changeScale(WEBSITE_SCALE_STEP)}
                  disabled={scale >= WEBSITE_MAX_MANUAL_SCALE} aria-label="Increase page size">+</button>
              </div>
              <input id="website-zoom-slider" className={styles.zoomSlider} type="range"
                min={WEBSITE_MIN_MANUAL_SCALE * 100} max={WEBSITE_MAX_MANUAL_SCALE * 100} step="1"
                value={percentage} aria-valuetext={`${percentage} percent`}
                onChange={(event) => setPreference({ mode: 'manual', scale: Number(event.target.value) / 100 })} />
              <button type="button" className={styles.fitButton} onClick={() => setPreference({ mode: 'auto' })}>Fit to screen</button>
            </div>
          </dialog> : null}
        </div>
        {controlHost ? createPortal(controls, controlHost) : null}
      </div>
    </div>
    {landscapeEntry}
  </WebsiteCanvasContext.Provider>;
}
