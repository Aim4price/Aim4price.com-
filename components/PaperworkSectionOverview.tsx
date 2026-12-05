'use client';

import {useState} from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import {useDialogPageSize} from './asset-register/useDialogPageSize';
import {paperworkCardLayout} from './asset-register/paperworkCardLayout';
import actionStyles from './asset-register/RegisterActionButton.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';
import ui from './AssetPaperworkFields.module.css';

export type SectionSummary = {state:'ready'|'partial'|'complete'; caption:string};
export type SectionTile<T extends string> = SectionSummary & {title:T; icon:string};

const paperworkIcons = {Finance:'finance', Insurance:'insurance', Licence:'license', Accounting:'accounting'} as const;

export default function PaperworkSectionOverview<T extends string>({kind, tiles, busy, onOpen, lastSection}: {
  kind:'Finance'|'Insurance'|'Accounting'|'Licence'; tiles:SectionTile<T>[]; busy:boolean; onOpen:(topic:T)=>void; lastSection?:string;
}) {
  const {rowHeight, columnWidth, maxColumns} = paperworkCardLayout;
  const grid = useDialogPageSize(true, rowHeight, 300, 8, columnWidth, maxColumns);
  const [first, setFirst] = useState(Math.max(0, tiles.findIndex(tile=>tile.title===lastSection)));
  const page = Math.min(Math.floor(first / grid.size), Math.ceil(tiles.length / grid.size) - 1);
  const start = page * grid.size;
  const prefix = kind.toLowerCase();
  return <div ref={grid.ref} className={ui.financeOverview} {...{['data-'+prefix+'-overview']:true}}>
    <div className={ui.financeTiles}>
      {tiles.slice(start, start + grid.size).map(({title:topic, state, caption, icon}, index) => {
        const primary = start + index === 0;
        const stateLabel = state === 'complete' ? 'Complete' : state === 'partial' ? 'In progress' : '';
        return <button type="button" aria-haspopup={primary ? 'dialog' : undefined} key={topic} {...{['data-'+prefix+'-section']:topic}}
          className={`${cards.card} ${ui.paperworkCard}`} data-state={state} title={caption} disabled={busy}
          aria-label={[topic, stateLabel, caption].filter(Boolean).join(' — ')} onClick={()=>onOpen(topic)}>
          <span className={cards.icon} aria-hidden="true">{primary ? <AssetUpdateSectionIcon section={paperworkIcons[kind]}/> :
            topic === 'Payment terms' ? <AssetDetailIcon kind="year"/> : topic === 'Documents' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M5 3h9l5 5v13H5zM14 3v6h5"/></svg> :
            <AssetOptionIcon value={icon}/>}
          </span>
          <span className={cards.copy}><strong>{topic}</strong><small className={actionStyles.caption}>{caption}</small></span>
          {state === 'complete' ? <AssetOptionIcon value="yes" className={ui.completeIcon}/> :
            state === 'partial' ? <AssetOptionIcon value="clock"/> :
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="m9 5 7 7-7 7"/></svg>}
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
