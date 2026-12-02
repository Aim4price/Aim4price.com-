'use client';
import FilterFlow, {FilterQuestion} from '../../components/FilterFlow';
import SharedInboxRow from '../../components/leads/SharedInboxRow';
import {useRouter} from 'next/navigation';
import {useEffect, useState, useTransition} from 'react';
import type {listReceivedSharedEnquiries} from '../../lib/guest-leads';
import {WorkspaceTitlePanel, workspaceStyles} from '../../components/WorkspacePrimitives';
import SharedAssetStatus, {type SharedStatus} from '../../components/leads/SharedAssetStatus';
import SharedUmbrellaSummary from '../../components/leads/SharedUmbrellaSummary';
import asset from '../asset-register/page.module.css';
import lead from '../leads/page.module.css';
import card from '../leads/shared-assets.module.css';

type Share = Awaited<ReturnType<typeof listReceivedSharedEnquiries>>[number];
const receivedDate = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});

const defaults = {year: '', month: '', status: 'all' as SharedStatus, kind: 'All'};
const periodFormat = new Intl.DateTimeFormat('en-GB', {month:'2-digit', year:'numeric', timeZone:'Africa/Johannesburg'});
const monthNames = new Intl.DateTimeFormat('en-GB', {month:'long', timeZone:'UTC'});
const months = Array.from({length:12}, (_, i) => ({
  value: String(i + 1).padStart(2, '0'),
  label: monthNames.format(Date.UTC(2000, i, 1)),
}));

export default function BusinessSharedAssets({shares,notice}:{shares:Share[];notice:string}) {
  const router = useRouter();
  const [refreshing,startTransition] = useTransition();
  const [applied,setApplied] = useState(defaults);
  const [draft,setDraft] = useState<typeof defaults | null>(null);
  const [removed,setRemoved] = useState<string[]>([]);
  const removal = (id:string) => ({id,onRemoved:()=>{setRemoved(current=>[...current,id]);router.refresh();}});
  const {status, kind} = applied;
  const [query,setQuery] = useState('');
  useEffect(()=>{
    const refresh = () => router.refresh();
    refresh();
    window.addEventListener('pageshow',refresh);
    window.addEventListener('focus',refresh);
    return () => {window.removeEventListener('pageshow',refresh);window.removeEventListener('focus',refresh);};
  },[router]);
  const years = new Set<string>();
  const periodShares = shares.filter(share => {
    if (removed.includes(share.token)) return false;
    const [month, year] = periodFormat.format(new Date(share.created_at)).split('/');
    years.add(year);
    return (!applied.year || applied.year === year) && (!applied.month || applied.month === month);
  });
  const needle = query.trim().toLowerCase();
  const matchingShares = periodShares.flatMap(share => {
    const assets = share.assets;
    const group = !share.register && (Boolean(share.umbrella) || assets.length > 1);
    if ((kind === 'Asset groups' && !group) || (kind === 'Individual assets' && (group || share.register)) || (kind === 'Registers' && !share.register)) return [];
    const matches = assets.some(item =>
      [share.sender, share.title, item.title, item.serial].some(field => field?.toLowerCase().includes(needle)));
    return matches ? [{ share, assets, group }] : [];
  });
  const newCount = matchingShares.filter(({ share }) => !share.viewed).length;
  const rows = matchingShares.filter(({ share }) => status === 'all' || share.viewed === (status === 'viewed'));
  const registerCount = rows.filter(row => row.share.register).length;
  const umbrellaCount = rows.filter(row => row.group).length;
  const individualCount = rows.length - umbrellaCount - registerCount;
  function memberCard(share:Share,item:Share['assets'][number],date:string) {
    const query = new URLSearchParams({share:share.token,asset:item.id || ''});
    const href = item.id ? '/business?' + query : '/asset-share/' + share.token;
    return <article key={item.id || item.title} className={card.frame}><SharedInboxRow removal={removal(share.token)} title={item.title} sender={share.sender} date={date} href={href}/></article>;
  }
  return <main className={`${asset.page} ${workspaceStyles.page} ${lead.leadsPage} ${lead.dealerOwnerParity} ${lead.dealerDesktopLeads}`}>
    <section className={`${asset.shell} ${workspaceStyles.shell}`}><section id="received-enquiries" className={`${asset.registerPanel} ${lead.leadsRegisterPanel}`}>
      <WorkspaceTitlePanel title="Shared Assets" helpTopic="sharedEnquiries"/>
      {notice ? <p role="status" className={asset.notice}>{notice}</p> : <>
        <SharedAssetStatus statusFilter={status} chooseLeadStatusFilter={status=>setApplied(previous=>({...previous,status}))} newCount={newCount} total={matchingShares.length}/>
        <div className={`${asset.toolbar} ${workspaceStyles.controlsRow} ${lead.leadSearchToolbar}`}>
          <label className={`${asset.searchWrap} ${workspaceStyles.searchField}`}><input className={asset.searchInput} type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search shared assets" placeholder="Search sender, asset group, asset or serial"/></label>
          <div className={lead.leadToolbarActions}><button type="button" className={`${card.toggle} ${card.secondary}`} disabled={refreshing} onClick={()=>startTransition(()=>router.refresh())}>{refreshing?'Refreshing…':'Refresh'}</button>
            <button type="button" className={`${asset.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionMint} ${lead.leadFilterButton} ${asset.filterTriggerButton}`} aria-haspopup="dialog" aria-expanded={draft !== null} onClick={()=>setDraft(applied)}>
              <svg className={asset.buttonIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M6 12h12M9 18h6"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/></svg>
              Filter shared assets
            </button></div>
        </div>
        <div className={`${lead.leadResultSummary} ${lead.leadResultSummaryDealer}`}><strong>{rows.length} {rows.length===1?'share':'shares'} · {individualCount} individual {individualCount===1?'asset':'assets'} · {umbrellaCount} {umbrellaCount===1?'asset group':'asset groups'}{registerCount > 0 && ` · ${registerCount} ${registerCount === 1 ? 'register' : 'registers'}`}</strong></div>
        <div className={lead.leadStack}>{rows.map(({share,assets,group})=>{
          const date=receivedDate.format(new Date(share.created_at));
          if (share.register) return <article key={share.token} className={card.frame}>
            <SharedInboxRow removal={removal(share.token)} fullRegister title={share.title} assetCount={share.assetCount} sender={share.sender} date={date}
              href={'/business?' + new URLSearchParams({group:share.token})}/>
          </article>;
          if (!group) return <div key={share.token}>{memberCard(share,assets[0],date)}</div>;
          return <div key={share.token} className={`${asset.assetGroupHeaderRow} ${card.frame}`}>
            <SharedUmbrellaSummary removal={removal(share.token)} title={share.title} titles={assets.map(member=>member.title)} sender={share.sender} date={date}
              href={'/business?' + new URLSearchParams({group:share.token})}/>
          </div>;
        })}</div>
        {!rows.length && <p className={asset.emptyState}>{shares.length?'No shares match your search or filters.':'Assets shared with your business will appear here.'}</p>}
      </>}
    </section></section>
    {draft && <FilterFlow overview title="Filter shared assets" onClose={()=>setDraft(null)}
      onClear={()=>{setApplied(defaults);setDraft(defaults);}}
      onApply={()=>{setApplied(draft);setDraft(null);}}>
      <FilterQuestion label="Year" value={draft.year} options={[{value:'',label:'All years'}, ...Array.from(years).sort().reverse().map(year=>({value:year,label:year}))]} onChange={year=>setDraft({...draft,year})}/>
      <FilterQuestion label="Month" value={draft.month} options={[{value:'',label:'All months'}, ...months]} onChange={month=>setDraft({...draft,month})}/>
      <FilterQuestion label="Status" value={draft.status} options={[{value:'all',label:'All shared'},{value:'new',label:'New'},{value:'viewed',label:'Viewed'}]} onChange={status=>setDraft({...draft,status:status as SharedStatus})}/>
      <FilterQuestion label="Share type" value={draft.kind} options={['All','Individual assets','Asset groups','Registers'].map(kind=>({value:kind,label:kind}))} onChange={kind=>setDraft({...draft,kind})}/>
    </FilterFlow>}
  </main>;
}
