'use client';
import { publicSiteUrl } from '../../lib/public-site-url';
import { useState } from 'react';
import styles from './BusinessNetwork.module.css';
export default function BusinessInvite(){
 const [notice,setNotice]=useState('');
 return <section className={styles.panel}><strong>Invite a business yourself</strong><p>Send the acceptance link from your own email or WhatsApp. atASSET records the response; an admin publishes the listing.</p>
 <a href="/business-network/join" target="_blank" rel="noreferrer">Open acceptance page</a>
 <button type="button" className={styles.button} onClick={async()=>{const url=publicSiteUrl(`/business-network/join`);try{await navigator.clipboard.writeText(url);setNotice('Acceptance link copied.');}catch{setNotice(url);}}}>Copy acceptance link</button>
 {notice&&<p role="status">{notice}</p>}</section>;
}
