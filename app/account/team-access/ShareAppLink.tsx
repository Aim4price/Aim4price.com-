'use client';

import { useState } from 'react';
import QrCodePreview from '../../../components/QrCodePreview';
import ShareLinkDelivery from '../../../components/asset-register/ShareLinkDelivery';
import layout from '../../../components/asset-register/TrackerInstallShareDialog.module.css';
import TeamModal from '../../../components/team/TeamModal';
import styles from '../../../components/team/team.module.css';
import { publicSiteUrl } from '../../../lib/public-site-url';

export default function ShareAppLink() {
  const [link, setLink] = useState('');

  return <>
    <button type="button" className={styles.button} onClick={() => setLink(publicSiteUrl('/install'))}>Share app link</button>
    {link && (
      <TeamModal ownerStyle title="Share app link" onClose={() => setLink('')}>
        <div className={styles.body}>
          <div className={layout.layout}>
            <div className={layout.sharePanel}>
              <ShareLinkDelivery
                link={link}
                copy={{ subject: 'Install atASSET', body: `Open this link on your phone to install atASSET and sign in with your own details.\n\n${link}` }}
                description="Send atASSET to someone’s phone."
                hint="Each person signs in with their own username or email."
                previewLabel="Open install page"
                linkLabel="App installation link"
              />
            </div>
            <div className={layout.qrPanel}>
              <strong>Scan with your phone</strong>
              <div className={layout.qr}><QrCodePreview value={link} label="QR code to install atASSET" /></div>
            </div>
          </div>
        </div>
      </TeamModal>
    )}
  </>;
}
