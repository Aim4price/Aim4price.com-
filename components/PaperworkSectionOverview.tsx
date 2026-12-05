'use client';

import {useState} from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import {useDialogPageSize} from './asset-register/useDialogPageSize';
import ui from './AssetPaperworkFields.module.css';

export type SectionSummary = {state:'ready'|'partial'|'complete'; caption:string};
export type SectionTile<T extends string> = SectionSummary & {title:T; icon:string};

export default function PaperworkSectionOverview<T extends string>({kind, tiles, busy, onOpen, lastSection}: {
  kind:'Finance'|'Insurance'|'Accounting'; tiles:SectionTile<T>[]; busy:boolean; onOpen:(topic:T)=>void; lastSection?:string;
}) {
  const grid = useDialogPageSize(true, 78, 300, 8, 260);
  const [first, setFirst] = useState(Math.max(0, tiles.findIndex(tile=>tile.title===lastSection)));
  const page = Math.min(Math.floor(first / grid.size), Math.ceil(tiles.length / grid.size) - 1);
  const start = page * grid.size;
  return <div ref={grid.ref} className={ui.financeOverview} data-finance-overview={kind === 'Finance' || undefined} data-insurance-overview={kind === 'Insurance' || undefined} data-accounting-overview={kind === 'Accounting' || undefined}>
    <div className={ui.financeTiles}>
      {tiles.slice(start, start + grid.size).map(({title:topic, state, caption, icon}) => {
        const stateLabel = state === 'complete' ? 'Complete' : state === 'partial' ? 'In progress' : '';
        return <button type="button" aria-haspopup={topic === tiles[0].title ? 'dialog' : undefined} key={topic} data-finance-section={kind === 'Finance' ? topic : undefined} data-insurance-section={kind === 'Insurance' ? topic : undefined} data-accounting-section={kind === 'Accounting' ? topic : undefined} data-state={state} disabled={busy}
          aria-label={[topic, stateLabel, caption].filter(Boolean).join(' — ')} onClick={()=>onOpen(topic)}>
          {state === 'partial' ? <i aria-hidden="true" className={ui.partialRing}/> :
            state === 'complete' ? <AssetOptionIcon value="yes" className={ui.completeIcon}/> :
            topic === 'Payment terms' ? <AssetDetailIcon kind="year"/> : topic === 'Documents' ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5zM14 3v6h5"/></svg> :
            <AssetOptionIcon value={icon}/>}
          <span><strong>{topic}</strong><small>{caption}</small></span>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>
        </button>;
      })}
    </div>
    {tiles.length > grid.size && <nav className={ui.pager} aria-label={kind+' sections'}>
      <button type="button" disabled={page === 0} onClick={()=>setFirst(start-grid.size)}>Previous</button>
      <span>{page+1} / {Math.ceil(tiles.length/grid.size)}</span>
      <button type="button" disabled={start + grid.size >= tiles.length} onClick={()=>setFirst(start+grid.size)}>More sections</button>
    </nav>}
  </div>;
}
