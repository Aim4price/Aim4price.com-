'use client';
import type {ReactNode} from 'react';
import SharedAssetCountIcon from '../leads/SharedAssetCountIcon';
import register from '../../app/asset-register/page.module.css';
import overview from '../../app/asset-register/asset-register-overview.module.css';
import shared from '../../app/leads/shared-assets.module.css';
import documents from '../../app/documents/page.module.css';

const categories = {
  note: {tone:overview.categoryNote, path:'M4 4h16v12H9l-5 4V4ZM8 8h8M8 12h5'},
  problem: {tone:overview.categoryProblem, path:'M12 3 2.8 19h18.4L12 3ZM12 9v4M12 16.5h.01'},
  maintenance: {tone:overview.categoryMaintenance, path:'M14.8 6.2a5.2 5.2 0 0 0-6.5 6.5L3.6 17.4a2.1 2.1 0 1 0 3 3l4.7-4.7a5.2 5.2 0 0 0 6.5-6.5l-3 3-3-3 3-3Z'},
  licence: {tone:overview.categoryLicence, path:'M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4M16 3v4M4 10h16M8 14h3'},
  schedule: {tone:overview.categoryLicence, path:'M4 6h16v14H4zM8 3v5M16 3v5M4 10h16M9 15l2 2 4-4'},
  update: {tone:overview.categoryMaintenance, path:'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M17 3l4 4-9 9-5 1 1-5 9-9Z'},
};

export type UpdateCategory = keyof typeof categories | 'share';

export function RegisterUpdateIcon({category, count, compact = false}: {category:UpdateCategory; count?:number; compact?:boolean}) {
  const size = compact ? overview.compactIcon : '';
  if (category === 'share') return <SharedAssetCountIcon count={count} className={`${overview.categoryIcon} ${overview.categoryMaintenance} ${size}`}/>;
  const {tone,path} = categories[category];
  return <span aria-hidden="true" className={`${shared.icon} ${overview.categoryIcon} ${tone} ${size}`}>
    <svg viewBox="0 0 24 24"><path d={path}/></svg>
  </span>;
}

export default function RegisterUpdateCard({category,count,title,preview,openLabel,onOpen,removal,unread}: {
  category:UpdateCategory; count?:number; title:string; preview:string; openLabel:string; onOpen:()=>void; removal?:ReactNode; unread?:boolean;
}) {
  return <div className={shared.frame}>
    <article className={`${shared.card} ${register.cardToggleSurface}`} data-message-banner data-unread={unread} onClick={event => {
      if ((event.target as Element).closest('button') || window.getSelection()?.toString()) return;
      event.currentTarget.querySelector('button')?.focus({preventScroll:true});
      onOpen();
    }}>
      <span aria-hidden="true" data-tooltip="Open update" className={`${register.controlTooltip} ${register.cardToggleHint}`}/>
      <RegisterUpdateIcon category={category} count={count}/>
      <div className={shared.body}>
        <div className={shared.heading}><h2>{title}</h2>{unread && <span className={shared.newTag}>New</span>}</div>
        <div className={shared.metadata}><p className={overview.updatePreview}>{preview}</p></div>
      </div>
      <div className={shared.actions}>
        <button type="button" className={documents.disclosureAction} aria-label={openLabel} aria-haspopup="dialog" data-tooltip="Open update" onClick={onOpen}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          Open
        </button>
        {removal}
      </div>
    </article>
  </div>;
}
