'use client';
import {useState} from 'react';
import ShareHistory from './ShareHistory';
import { AssetShareDestinationPicker } from './AssetExternalShare';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';

import base from './ShareDestinationDialog.module.css';
import styles from './InsideShareDialog.module.css';

type Props = {
  assetIds?: string[];
  umbrellaId?: string;
  kind: 'register' | 'umbrella' | 'asset';
  titleId: string;
  subject: string;
  serialNumber?: string;
  assetDetails?: string;
  disabled?: boolean;
  onClose: () => void;
  onSendLink: () => void;
  onInside: () => void;
  onOutside: () => void;
};

/** Shared entry point; the existing sharing flows still own recipients and sending. */
export default function ShareDestinationDialog({ assetIds=[], umbrellaId, kind, subject, assetDetails, disabled = false, onClose, onSendLink, onInside, onOutside }: Props) {
  const [history,setHistory]=useState(false);
  return (
    <AssetAccessSettingsDialog shareLayout subjectHeader={!history} title={history ? 'Sharing history' : subject} assetTitle={history ? subject : assetDetails || `${assetIds.length} ${assetIds.length === 1 ? 'asset' : 'assets'}${kind === 'umbrella' ? ' in this group' : kind === 'register' ? ' in this register' : ''}`} onClose={()=>{if(!disabled) onClose();}}>
        {history ? <ShareHistory assetIds={assetIds} umbrellaId={umbrellaId} subject={subject} onBack={()=>setHistory(false)}/> : <div className={styles.destinationBody}>
          <AssetShareDestinationPicker onSendLink={onSendLink} onInside={onInside} onOutside={onOutside} disabled={disabled} />
          {(assetIds.length > 0 || umbrellaId) && <div className={base.historyActions}><button type="button" disabled={disabled} onClick={()=>setHistory(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.6 7M3 4v7h7M12 7v5l3 2" /></svg><span>Sharing history</span><span className={base.historyHint}>Manage shared links</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button></div>}
        </div>}
    </AssetAccessSettingsDialog>
  );
}
