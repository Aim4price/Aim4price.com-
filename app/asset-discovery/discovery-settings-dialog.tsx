"use client";

import { useState } from "react";
import { useLeadDialog } from "../../components/leads/useLeadDialog";
import chrome from "../../components/AccountDialog.module.css";
import backdrop from "../../components/DiscoveryDetails.module.css";
import account from "../account/page.module.css";
import preferences from "../account/notifications/page.module.css";
import styles from "./page.module.css";

type Props = {
  enabled: boolean;
  eligibleAssetCount: number;
  owner: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (enabled: boolean) => void;
};

export default function DiscoverySettingsDialog({ enabled, eligibleAssetCount, owner, busy, error, onClose, onSave }: Props) {
  const [showAssets, setShowAssets] = useState(enabled);
  const panel = useLeadDialog(onClose, busy);
  const changed = showAssets !== enabled;
  const turningOff = changed && !showAssets;
  const count = eligibleAssetCount === 0 ? "No eligible assets"
    : `${eligibleAssetCount} eligible ${eligibleAssetCount === 1 ? "asset" : "assets"}`;
  const register = owner ? "your register" : "your own register";

  return (
    <div className={backdrop.overlay} data-website-overlay data-page-scroll-lock
      onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section ref={panel} id="discovery-settings" role="dialog" aria-modal="true" aria-labelledby="discovery-settings-title"
        className={`${chrome.surface} ${chrome.flush} ${styles.settingsPanel}`}>
        <header className={chrome.header}>
          <h2 id="discovery-settings-title">Discovery settings</h2>
          <button type="button" className={chrome.close} onClick={onClose}
            aria-label="Close Discovery settings" data-modal-close="true" disabled={busy}>×</button>
        </header>
        <div className={`${chrome.body} ${preferences.options}`}>
          <button type="button" className={`${preferences.row} ${styles.settingsToggle}`} role="switch" aria-checked={showAssets}
            aria-labelledby="discovery-visibility-label" aria-describedby="discovery-eligible-count"
            disabled={busy} onClick={() => setShowAssets(value => !value)}>
            <span className={styles.settingsLabel}>
              <strong id="discovery-visibility-label">Show my assets</strong>
              <small id="discovery-eligible-count">
                {count} in {register}.
              </small>
            </span>
            <span aria-hidden="true" className={showAssets ? preferences.on : preferences.off}>{showAssets ? "On" : "Off"}</span>
          </button>
          {turningOff && (
            <p className={styles.settingsNote} role="status">
              {owner
                ? "Saving pauses browsing and ends your pending Discovery enquiries and approved access."
                : "Saving ends pending enquiries and approved access to these assets. You can still browse Discovery."}
              {" Your assets stay in your register."}
            </p>
          )}
          {error && <p role="alert" className={`${account.modalInlineNotice} ${account.modalInlineNoticeError}`}>{error}</p>}
        </div>
        <footer className={`${chrome.footer} ${styles.settingsFooter}`}>
          {changed && <button type="button" className={account.ghostButton} onClick={onClose} disabled={busy}>Cancel</button>}
          <button type="button" className={account.primaryButton} disabled={busy}
            onClick={() => changed ? onSave(showAssets) : onClose()}>
            {busy ? "Saving…" : changed ? "Save changes" : "Done"}
          </button>
        </footer>
      </section>
    </div>
  );
}
