'use client';

import {useRouter} from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import SharedRegisterGroupCard from './SharedRegisterGroupCard';
import type {SharedRegisterGroup} from '../../lib/shared-register-groups';
import AssetFilterDialog, { ActiveAssetFilters, replaceFilterGroup, type FilterGroup } from '../AssetFilterDialog';
import RegisterAudienceReport from '../RegisterAudienceReport';
import { createPortal } from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import RegisterHeaderButton from './RegisterHeaderButton';
import SharedRegisterMessages from './SharedRegisterMessages';
import type { Audience } from '../../lib/register-paperwork';
import type { SharedRegisterMessage } from '../../lib/shared-register-messages';
import owner from '../../app/asset-register/page.module.css';
import overview from '../../app/asset-register/asset-register-overview.module.css';
import ui from './SharedRegisterWorkspace.module.css';

export type WorkspaceAsset = {
  id: string;
  title: string;
  search?: string;
  year?: string;
  condition?: string;
  value?: number | null;
  group?: SharedRegisterGroup;
  card: ReactElement<{className?: string}>;
  shareControl?: ReactNode;
  licenceExportToken?: string;
  finance?:boolean;
  financeExportToken?:string;
  manage?: () => void;
};

const sortOptions = [{value:'shared', label:'Share order'}, {value:'az', label:'Asset name A–Z'}, {value:'za', label:'Asset name Z–A'}];
const money = new Intl.NumberFormat('en-ZA', {style:'currency', currency:'ZAR', maximumFractionDigits:0});
const plural = (count: number, noun: string) => count + ' ' + noun + (count === 1 ? '' : 's');

function Icon({kind}: {kind: 'messages' | 'assets' | 'next' | 'search'}) {
  return <svg aria-hidden="true" className={owner.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'assets' && <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>}
    {kind === 'messages' && <><path d="M5 6h14M5 12h9M5 18h6"/><circle cx="18" cy="17" r="2.5"/></>}
    {kind === 'next' && <path d="m9 6 6 6-6 6"/>}
    {kind === 'search' && <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>}
  </svg>;
}

export default function SharedRegisterWorkspace({businessName, assets, messages = [], report, accountingReports=[], licensing=false, financing=false, readOwner, presented, guestReturnTo, openedLinks, live=false}: {
  businessName: string;
  assets: WorkspaceAsset[];
  messages?: SharedRegisterMessage[];
  report?: {audience: Audience; token: string; canDownload: boolean};
  accountingReports?: {token:string;ids:string[];canDownload:boolean;label:string}[];
  licensing?: boolean;
  financing?:boolean;
  readOwner?: string;
  presented?:string;
  guestReturnTo?:string;
  openedLinks?:string[];
  live?:boolean;
}) {
  const router=useRouter();
  useEffect(()=>{
    if(!live)return;
    const refresh=()=>{if(document.visibilityState==='visible')router.refresh();};
    const timer=window.setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[live,router]);
  const [removedIds,setRemovedIds]=useState<string[]>([]);
  const [acknowledged,setAcknowledged] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<'assets' | 'messages'>('assets');
  const [grouped, setGrouped] = useState(() => assets.some(a => a.group));
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState('shared');
  const [dialog, setDialog] = useState<'summary' | 'filters' | null>(null);
  const [summaryToken,setSummaryToken]=useState('');
  const accountingReport=accountingReports.length===1 ? accountingReports[0] : accountingReports.find(source=>source.token===summaryToken);
  const close=()=>{setDialog(null);setSummaryToken('');};
  const groups: FilterGroup<string>[] = [];
  for (const [field, label] of [['year','Year'], ['condition','Condition']] as const) {
    const values = [...new Set(assets.map(asset => asset[field]).filter((v): v is string => Boolean(v)))].sort();
    if (values.length) groups.push({label, section:'details', options:values.map(v => ({value:field+'='+v,label:v}))});
  }
  const options = groups.flatMap(group => group.options);
  const needles = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = assets.filter(asset => {
    const haystack = [asset.title,asset.search,asset.group?.name].join(' ').toLowerCase();
    const compact = haystack.replace(/[^a-z0-9]/g,'');
    return needles.every(term => haystack.includes(term) || (term.length > 1 && compact.includes(term))) && selected.every(value =>
      value === 'year='+asset.year || value === 'condition='+asset.condition);
  });
  if (sort !== 'shared') visible.sort((a,b) => (sort === 'az' ? 1 : -1) * a.title.localeCompare(b.title));
  const buckets = new Map<string, WorkspaceAsset[]>();
  const groupAssets = new Map<string, WorkspaceAsset[]>();
  for (const asset of assets) {
    if (!grouped || !asset.group) continue;
    const bucket = groupAssets.get(asset.group.key);
    if (bucket) bucket.push(asset); else groupAssets.set(asset.group.key,[asset]);
  }
  for (const asset of visible) {
    const key = grouped && asset.group ? 'group:'+asset.group.key : 'asset:'+asset.id;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(asset);
    else buckets.set(key,[asset]);
  }
  const assetIds = new Set(assets.map(asset => asset.id));
  const updates = messages.filter(m => !removedIds.includes(m.id) && (!m.assetId || assetIds.has(m.assetId))).sort((a,b) => b.date.localeCompare(a.date));
  const unreadIds = new Set(updates.filter(m => readOwner && m.unread && !acknowledged.has(m.id)).map(m => m.id));
  const messageStatus = unreadIds.size ? plural(unreadIds.size,'new update')
    : readOwner && updates.length ? 'Up to date' : plural(updates.length,'update');
  async function readMessage(id:string) {
    if (!readOwner || !unreadIds.has(id)) return;
    const response = await fetch('/api/received-register/read', {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({owner:readOwner,presented,ids:[id]})});
    if (!response.ok) throw new Error('Could not mark this update as read.');
    setAcknowledged(previous => new Set(previous).add(id));
    window.dispatchEvent(new Event('aim4price-notifications-updated'));
    router.refresh();
  }
  const title = businessName.trim() || 'Shared Assets';
  function clearFilters() { setSelected([]); setSort('shared'); }
  const sourceIds = JSON.stringify(openedLinks ?? []);
  const recordedOpening = useRef('');
  useEffect(() => {
    if (!readOwner) return;
    const mark = () => {
      if (document.visibilityState !== 'visible') return;
      const openingKey = JSON.stringify([readOwner,presented,sourceIds]);
      if (recordedOpening.current === openingKey) return;
      recordedOpening.current = openingKey;
      const retryOpening = () => {
        if (recordedOpening.current === openingKey) recordedOpening.current = '';
      };
      void fetch('/api/received-register/read', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({owner:readOwner,presented,openedLinks:JSON.parse(sourceIds),ids:[]})}).then(response=>{if (!response.ok) retryOpening();},retryOpening);
    };
    mark();
    window.addEventListener('focus',mark);
    document.addEventListener('visibilitychange',mark);
    return () => {window.removeEventListener('focus',mark);document.removeEventListener('visibilitychange',mark);};
  },[readOwner,presented,sourceIds]);
  return <div className={ui.workspace} data-shared-register-workspace>
    <header className={owner.registerHeader}>
    <div className={owner.registerTitleBlock+' '+owner.businessRegisterTitleBlock}><div className={owner.businessRegisterTitleCard}><h1>{title}</h1></div></div>
    <div className={owner.headerActions+' '+owner.sharedRegisterHeaderActions}>
      <RegisterHeaderButton action="summary" onClick={() => setDialog('summary')}
        aria-haspopup="dialog" aria-expanded={dialog === 'summary'} />
      <div className={owner.assetFilterWrap}>
        <RegisterHeaderButton action="filters" onClick={() => setDialog('filters')}
          filterCount={selected.length + (sort === 'shared' ? 0 : 1)}
          aria-haspopup="dialog" aria-expanded={dialog === 'filters'} />
      </div>
    </div>
    </header>
    <div className={overview.viewSwitch+' '+ui.switcher} role="group" aria-label="Choose Asset Register view">
      {(['messages','assets'] as const).map(key => <button key={key} type="button" aria-pressed={view===key} data-unread={key === 'messages' && unreadIds.size > 0}
        className={overview.viewSwitchButton+' '+(view===key ? overview.viewSwitchButtonActive : '')} onClick={() => setView(key)}>
        <span className={overview.viewSwitchIcon}><Icon kind={key}/></span>
        <span className={overview.viewSwitchCopy}><strong>{key === 'assets' ? 'Assets' : 'Messages & Notes'}</strong>
          <small aria-live={key === 'messages' ? 'polite' : undefined}>{key === 'assets' ? plural(assets.length,'asset') : messageStatus}</small></span>
        <span className={overview.viewSwitchChevron}><Icon kind="next"/></span>
      </button>)}
    </div>
    {view === 'messages' ? <SharedRegisterMessages messages={updates} sender={title} unreadIds={unreadIds} onRead={readMessage}
      removal={readOwner ? {owner:readOwner,presented,onRemoved:id=>{setRemovedIds(previous=>[...previous,id]);router.refresh();}} : undefined}/> : <>
      <div className={owner.toolbar+' '+ui.toolbar}>
        <label className={owner.searchWrap}><Icon kind="search"/><input type="search" className={owner.searchInput} aria-label="Search shared assets"
          placeholder="Search by name, brand, model or serial" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <div className={owner.toolbarViewSwitch+' '+ui.layoutSwitch} role="group" aria-label="Asset list view">{(['Individual','Grouped'] as const).map(label =>
          <button type="button" key={label} aria-pressed={grouped===(label === 'Grouped')} onClick={() => setGrouped(label === 'Grouped')}>{label}</button>)}</div>
      </div>
      <ActiveAssetFilters selected={selected} sort={sort} options={options} sortOptions={sortOptions} onRemove={v => setSelected(current => current.filter(x => x!==v))} onResetSort={() => setSort('shared')} onClear={clearFilters}/>
      <div className={owner.assetList}>{Array.from(buckets, ([key, members]) => {
        if (!grouped || !members[0].group) return <Fragment key={key}>{members[0].card}</Fragment>;
        if (sort === 'shared') members.sort((a,b) => Number(!!b.group?.primary)-Number(!!a.group?.primary) ||
          (a.group?.position ?? 0)-(b.group?.position ?? 0));
        const ids = new Set(members.map(a => a.id));
        const fullGroup = groupAssets.get(members[0].group.key)!;
        const licenceGroup = licensing || report?.audience === 'Licence renewal partner' || fullGroup.some(asset => asset.licenceExportToken);
        const financeGroup = financing || report?.audience==='Financier' || fullGroup.some(asset=>asset.finance || asset.financeExportToken);
        return <SharedRegisterGroupCard key={key} members={members} finance={financeGroup} specialistGroup={licenceGroup || financeGroup ? fullGroup : undefined}
          guestReturnTo={guestReturnTo} messages={updates.filter(m => m.assetId && ids.has(m.assetId))}/>;
      })}
        {!visible.length && <p className={owner.emptyState}>No shared assets match your search or filters.</p>}
      </div>
    </>}
    {dialog && createPortal(dialog === 'filters'
      ? <AssetFilterDialog groups={groups} options={options} selected={selected} sort={sort} sortOptions={sortOptions} resultCount={visible.length}
          onGroupChange={(choices,value) => setSelected(current => replaceFilterGroup(current,choices,value))}
          onSortChange={value => {setSort(value);setView('assets');}} onClear={clearFilters} onClose={close}/>
      : report ? <RegisterAudienceReport ids={assets.map(a => a.id)} {...report} mode={dialog} onClose={close}/>
      : accountingReport ? <RegisterAudienceReport audience="Accountant" ids={accountingReport.ids} token={accountingReport.token}
          canDownload={accountingReport.canDownload} mode="summary" onClose={close}/>
      : accountingReports.length ? <LeadActionDialog title="Accounting summary" assetTitle={title} onClose={close}>
          {accountingReports.map(source=><button type="button" className={owner.secondaryButton} key={source.token}
            onClick={()=>setSummaryToken(source.token)}>{source.label}</button>)}
        </LeadActionDialog>
      : <LeadActionDialog title="Register summary" assetTitle={title+' · '+plural(assets.length,'asset')} onClose={close}>
          <ul className={ui.summary}>{assets.map(a => <li key={a.id}><strong>{a.title}</strong>
            {a.value != null && <span>{money.format(a.value)} excl. VAT</span>}</li>)}</ul>
        </LeadActionDialog>, document.body)}
  </div>;
}
