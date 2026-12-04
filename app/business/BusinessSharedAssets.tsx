'use client';
import FilterFlow, {FilterQuestion} from '../../components/FilterFlow';
import SharedInboxRow from '../../components/leads/SharedInboxRow';
import {useRouter} from 'next/navigation';
import {useEffect, useState, useTransition} from 'react';
import type {registerInbox} from '../../lib/received-register';
import PartsInbox from '../../components/PartsInbox';
import {WorkspaceTitlePanel, workspaceStyles} from '../../components/WorkspacePrimitives';
import SharedAssetStatus, {type SharedStatus} from '../../components/leads/SharedAssetStatus';
import asset from '../asset-register/page.module.css';
import lead from '../leads/page.module.css';
import card from '../leads/shared-assets.module.css';

type Inbox = Awaited<ReturnType<typeof registerInbox>>;
const receivedDate = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});

const defaults = {year: '', month: '', status: 'all' as SharedStatus};
const periodFormat = new Intl.DateTimeFormat('en-GB', {month:'2-digit', year:'numeric', timeZone:'Africa/Johannesburg'});
const monthNames = new Intl.DateTimeFormat('en-GB', {month:'long', timeZone:'UTC'});
const months = Array.from({length:12}, (_, i) => ({
  value: String(i + 1).padStart(2, '0'),
  label: monthNames.format(Date.UTC(2000, i, 1)),
}));

export default function BusinessSharedAssets({shares:initial,remaining,unreadCounts,notice,base="/business"}: {
  shares:Inbox['shares']; remaining?:Inbox['remaining']; unreadCounts?:Inbox['unreadCounts']; notice:string; base?:"/leads"|"/business";
}) {
  const [badges,setBadges] = useState<{source:NonNullable<Inbox['unreadCounts']>;counts:Record<string,number> | null}>();
  useEffect(() => {
    if (!unreadCounts) return;
    let active = true;
    unreadCounts.then(
      counts => { if (active) setBadges({source:unreadCounts,counts}); },
      () => { if (active) setBadges({source:unreadCounts,counts:null}); },
    );
    return () => { active = false; };
  }, [unreadCounts]);
  const counts = badges && badges.source === unreadCounts ? badges.counts : undefined;
  const [loaded,setLoaded] = useState<{batch:Promise<Inbox['shares']>;rows:Inbox['shares'] | null}>();
  useEffect(() => {
    if (!remaining) return;
    let active = true;
    remaining.then(
      rows => { if (active) setLoaded({batch:remaining,rows}); },
      () => { if (active) setLoaded({batch:remaining,rows:null}); },
    );
    return () => { active = false; };
  }, [remaining]);
  const extra = loaded && loaded.batch === remaining ? loaded.rows : undefined;
  const firstShares = initial.map(share => ({
    ...share,
    unread: unreadCounts && share.assets.length ? counts?.[share.owner] : share.unread,
  }));
  const shares = extra ? firstShares.concat(extra).sort((a,b) => b.date.localeCompare(a.date)) : firstShares;
  const router = useRouter();
  const [refreshing,startTransition] = useTransition();
  const [applied,setApplied] = useState(defaults);
  const [draft,setDraft] = useState<typeof defaults | null>(null);
  const [removed,setRemoved] = useState<string[]>([]);
  const removal = (id:string) => ({id,onRemoved:()=>{setRemoved(current=>[...current,id.slice(7)]);router.refresh();}});
  const {status} = applied;
  const [query,setQuery] = useState('');
  useEffect(()=>{
    const refresh = () => router.refresh();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);
    const restore = (event:PageTransitionEvent) => { if (event.persisted) refresh(); };
    window.addEventListener('pageshow',restore);
    window.addEventListener('focus',refresh);
    return () => {window.clearInterval(timer);window.removeEventListener('pageshow',restore);window.removeEventListener('focus',refresh);};
  },[router]);
  const years = new Set<string>();
  const periodShares = shares.filter(share => {
    if (removed.includes(share.owner)) return false;
    const [month, year] = periodFormat.format(new Date(share.date)).split('/');
    years.add(year);
    return (!applied.year || applied.year === year) && (!applied.month || applied.month === month);
  });
  const needle = query.trim().toLowerCase();
  const matchingShares=periodShares.filter(share=>[share.sender,'Shared asset register'].some(value=>value.toLowerCase().includes(needle)) ||
    share.assets.some(item=>[item.title,item.serial].some(value=>value.toLowerCase().includes(needle))));
  const newShares = matchingShares.filter(share => !share.viewed || (share.unread ?? 0) > 0);
  const viewedShares = matchingShares.filter(share => share.viewed && share.unread === 0);
  const statusReady = newShares.length + viewedShares.length === matchingShares.length;
  const rows = status === 'new' ? newShares : status === 'viewed' ? viewedShares : matchingShares;
  return <main className={`${asset.page} ${workspaceStyles.page} ${lead.leadsPage} ${lead.dealerOwnerParity} ${lead.dealerDesktopLeads}`}>
    <section className={`${asset.shell} ${workspaceStyles.shell}`}>{base==='/leads' && <PartsInbox/>}<section id="received-enquiries" className={`${asset.registerPanel} ${lead.leadsRegisterPanel}`}>
      <WorkspaceTitlePanel title="Shared Assets" helpTopic="sharedEnquiries"/>
      {notice ? <p role="status" className={asset.notice}>{notice}</p> : <>
        <SharedAssetStatus statusFilter={status} chooseLeadStatusFilter={status=>setApplied(previous=>({...previous,status}))} includesUpdates newCount={statusReady ? newShares.length : null} total={remaining && !extra ? null : matchingShares.length}/>
        <div className={`${asset.toolbar} ${workspaceStyles.controlsRow} ${lead.leadSearchToolbar}`}>
          <div className={`${asset.searchWrap} ${workspaceStyles.searchField} ${card.inboxSearch}`}>
            <input className={asset.searchInput} type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search shared assets" placeholder="Search sender, asset group, asset or serial"/>
            <div className={card.refreshEnd}>
              <button type="button" className={card.inboxRefresh} aria-label="Refresh shared assets" aria-busy={refreshing}
                data-tooltip={refreshing ? 'Refreshing…' : 'Refresh shared assets'} aria-disabled={refreshing} onClick={()=>{if (!refreshing) startTransition(()=>router.refresh());}}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 0 1 15.36-6.36L21 8M21 3v5h-5"/>
                  <path d="M21 12a9 9 0 0 1-15.36 6.36L3 16M8 16H3v5"/>
                </svg>
              </button>
            </div>
          </div>
          <div className={lead.leadToolbarActions}>
            <button type="button" className={`${asset.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionMint} ${lead.leadFilterButton} ${asset.filterTriggerButton}`} aria-haspopup="dialog" aria-expanded={draft !== null} onClick={()=>setDraft(applied)}>
              <svg className={asset.buttonIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M6 12h12M9 18h6"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/></svg>
              Filter shared assets
            </button></div>
        </div>
        <div className={lead.leadStack}>{rows.map(share=><article key={share.owner} className={card.frame}>
          <SharedInboxRow removal={removal('sender:'+share.owner)} fullRegister title={share.assets.length ? 'Shared asset register' : 'Password-protected share'} assetCount={share.assets.length || undefined}
            sender={share.sender} viewed={share.viewed} unread={share.unread} date={receivedDate.format(new Date(share.date))}
            href={base+'?'+new URLSearchParams({sender:share.owner})}/>
        </article>)}</div>
        {(counts === null || (remaining && extra === null)) && <p role="status">Some shared assets could not load. Use Refresh to try again.</p>}
        {remaining && extra === undefined && <p role="status">Loading more shared assets…</p>}
        {!rows.length && (status === 'all' || statusReady) && (!remaining || extra) && <p className={asset.emptyState}>{shares.length?'No shares match your search or filters.':'Assets shared with your business will appear here.'}</p>}
      </>}
    </section></section>
    {draft && <FilterFlow overview title="Filter shared assets" onClose={()=>setDraft(null)}
      onClear={()=>{setApplied(defaults);setDraft(defaults);}}
      onApply={()=>{setApplied(draft);setDraft(null);}}>
      <FilterQuestion label="Year" value={draft.year} options={[{value:'',label:'All years'}, ...Array.from(years).sort().reverse().map(year=>({value:year,label:year}))]} onChange={year=>setDraft({...draft,year})}/>
      <FilterQuestion label="Month" value={draft.month} options={[{value:'',label:'All months'}, ...months]} onChange={month=>setDraft({...draft,month})}/>
      <FilterQuestion label="Status" value={draft.status} options={[{value:'all',label:'All shared'},{value:'new',label:'New'},{value:'viewed',label:'Viewed'}]} onChange={status=>setDraft({...draft,status:status as SharedStatus})}/>
    </FilterFlow>}
  </main>;
}
