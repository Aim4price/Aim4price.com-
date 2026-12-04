'use client';
import {useState} from 'react';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {createPortal} from '../WebsitePortal';
import ReceivedShareMenu from '../leads/ReceivedShareMenu';
import LeadActionDialog from '../leads/LeadActionDialog';
import RegisterUpdateCard, {RegisterUpdateIcon} from './RegisterUpdateCard';
import owner from '../../app/asset-register/page.module.css';
import overview from '../../app/asset-register/asset-register-overview.module.css';
import reader from './AssetMessageReader.module.css';
import styles from './SharedRegisterWorkspace.module.css';

const dateFormat = new Intl.DateTimeFormat('en-ZA',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});

export default function SharedRegisterMessages({messages,sender,removal,unreadIds,onRead}:{messages:SharedRegisterMessage[];sender:string;
  unreadIds:ReadonlySet<string>; onRead:(id:string)=>Promise<void>;
  removal?:{owner:string;presented?:string;onRemoved:(id:string)=>void};
}) {
  const [openId,setOpenId] = useState<string|null>(null);
  const [failedId,setFailedId] = useState<string|null>(null);
  function openMessage(id:string) {
    setOpenId(id);
    setFailedId(null);
    if (unreadIds.has(id)) void onRead(id).catch(() => setFailedId(id));
  }
  const opened = messages.find(message=>message.id===openId);
  return <section className={overview.overview} aria-label="Shared messages and notes">
    <div className={owner.assetList}>
      {messages.map(message=>{
        const kind = message.kind ?? 'note';
        const author = message.author || sender;
        const names = message.sharedAssets;
        const headline = kind==='share' && names?.length
          ? (names.length===1 ? '1 asset shared' : `${names.length} assets shared`)
          : kind==='note' ? `Message from ${author}` : message.assetTitle || message.title;
        const preview = names?.length ? names.slice(0,2).join(' · ')+(names.length>2 ? ` · +${names.length-2} more` : '')
          : [kind==='note' ? message.assetTitle : message.assetTitle ? message.title : '',message.text].filter(Boolean).join(' · ');
        return <RegisterUpdateCard key={message.id} category={kind} count={names?.length} title={headline} preview={preview} unread={unreadIds.has(message.id)}
          removal={removal && <ReceivedShareMenu kind="message" title={headline} id={message.id} owner={removal.owner}
            presented={removal.presented} onRemoved={()=>removal.onRemoved(message.id)}/>}
          openLabel={`Open message: ${message.title}`} onOpen={()=>openMessage(message.id)}/>;
      })}
      {!messages.length && <p className={owner.emptyState}>No messages or notes have been shared yet.</p>}
    </div>
    {opened && createPortal(<LeadActionDialog title={opened.title}
      titleIcon={<RegisterUpdateIcon category={opened.kind ?? 'note'} count={opened.sharedAssets?.length} compact/>}
      assetTitle={[opened.assetTitle,opened.author || sender].filter(Boolean).join(' · ')} closeLabel="Close message"
      className={`${reader.dialog} ${overview.overviewDialog}`} onClose={()=>setOpenId(null)}>
      <div className={overview.messagePanel}>
        {opened.sharedAssets?.length ? <>
          <div className={overview.messageContext}><strong>{opened.sharedAssets.length} {opened.sharedAssets.length===1 ? 'asset' : 'assets'}</strong></div>
          <ul className={styles.assetNames}>{opened.sharedAssets.map((name,i)=><li key={i}>{name}</li>)}</ul>
        </> : <p>{opened.text}</p>}
        {failedId === opened.id && unreadIds.has(opened.id) && <p role="alert">Couldn’t mark this update as read. <button type="button" className={owner.secondaryButton} onClick={()=>openMessage(opened.id)}>Try again</button></p>}
        {opened.date && <small><time dateTime={opened.date}>{dateFormat.format(new Date(opened.date))}</time></small>}
      </div>
    </LeadActionDialog>,document.body)}
  </section>;
}
