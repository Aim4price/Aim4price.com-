'use client';

import {useLayoutEffect, useRef} from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import actionStyles from './asset-register/RegisterActionButton.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';
import ui from './AssetPaperworkFields.module.css';

export type SectionSummary = {state:'ready'|'partial'|'complete'|'deferred'|'optional'; caption:string};
export type SectionTile<T extends string> = SectionSummary & {title:T; icon:string};

const paperworkIcons = {Finance:'finance', Insurance:'insurance', Licence:'license', Accounting:'accounting'} as const;

export default function PaperworkSectionOverview<T extends string>({kind, tiles, busy, onOpen, lastSection}: {
  kind:'Finance'|'Insurance'|'Accounting'|'Licence'; tiles:SectionTile<T>[]; busy:boolean; onOpen:(topic:T)=>void; lastSection?:string;
}) {
  const returningButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    returningButton.current?.focus({preventScroll:true});
    returningButton.current?.scrollIntoView({block:'nearest'});
  }, []);
  const prefix = kind.toLowerCase();
  const needsDetail = tiles.filter(tile=>tile.state==='partial');
  const waiting = tiles.filter(tile=>tile.state==='deferred');
  // A started first-loss record is particularly important to finish before sharing.
  const next = needsDetail.find(tile=>tile.title==='Terms and limits') ?? needsDetail[0];
  const deferredText = waiting.length+' '+(waiting.length===1 ? 'section' : 'sections')+' to confirm';
  const stateLabels = {complete:'Complete',partial:'Needs detail',deferred:'To confirm',optional:'Optional',ready:''};
  return <div className={ui.financeOverview} {...{['data-'+prefix+'-overview']:true}}>
    {kind!=='Licence' && <p className={ui.guidance} aria-live="polite">
      {next ? <>{needsDetail.length===1 ? 'One section to finish' : needsDetail.length+' sections to finish'} · <button type="button" disabled={busy} onClick={()=>onOpen(next.title)}>{next.caption}</button>{waiting.length>0 && ' · '+deferredText}</>
        : waiting.length ? deferredText+' · '+waiting[0].caption : 'All applicable details recorded.'}
    </p>}
    <div className={ui.financeTiles}>
      {tiles.map(({title:topic, state, caption, icon}, index) => {
        const primary = index === 0;
        const stateLabel = stateLabels[state];
        return <button type="button" aria-haspopup={primary ? 'dialog' : undefined} key={topic} ref={topic === lastSection ? returningButton : undefined} {...{['data-'+prefix+'-section']:topic}}
          className={`${cards.card} ${ui.paperworkCard}`} data-state={state} title={[stateLabel,caption].filter(Boolean).join(' · ')} disabled={busy}
          aria-label={[topic, stateLabel, caption].filter(Boolean).join(' — ')} onClick={()=>onOpen(topic)}>
          <span className={cards.icon} aria-hidden="true">{primary ? <AssetUpdateSectionIcon section={paperworkIcons[kind]}/> :
            topic === 'Payment terms' ? <AssetDetailIcon kind="year"/> : topic === 'Documents' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M5 3h9l5 5v13H5zM14 3v6h5"/></svg> :
            <AssetOptionIcon value={icon}/>}
          </span>
          <span className={cards.copy}><strong>{topic}</strong><small title={state==='optional' ? 'Optional · '+caption : caption} className={actionStyles.caption}>{state==='optional' ? 'Optional · ' : ''}{caption}</small></span>
          {state === 'complete' ? <AssetOptionIcon value="yes" className={ui.completeIcon}/> :
            state === 'deferred' ? <AssetOptionIcon value="unknown"/> : state === 'partial' ? <AssetOptionIcon value="clock"/> :
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="m9 5 7 7-7 7"/></svg>}
        </button>;
      })}
    </div>
  </div>;
}
