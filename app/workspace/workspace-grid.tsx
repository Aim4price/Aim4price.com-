'use client';

import Link from 'next/link';
import { useState } from 'react';
import ShareDisclosureDialog from '../../components/asset-register/ShareDisclosureDialog';
import ContourCardSurface from '../../components/ContourCardSurface';
import PageHelp from '../../components/PageHelp';
import type { PageHelpTopic } from '../../lib/page-help';
import type { workspaceCards, WorkspaceRole } from '../../lib/workspace-navigation';
import { useWorkspaceVisibility } from '../../lib/use-workspace-visibility';
import { cardTopic } from './card-help';
import styles from './workspace.module.css';

type Cards = ReturnType<typeof workspaceCards>;

export function WorkspaceTile({ label, href, topic, screenshot, description, locked = false }: {
  label: string;
  href: string;
  topic: PageHelpTopic;
  screenshot?: string;
  description?: string;
  locked?: boolean;
}) {
  const [hovered,setHovered] = useState(false);
  const [focused,setFocused] = useState(false);
  const [requested,setRequested] = useState(false);
  const [loaded,setLoaded] = useState<string>();
  return <article className={styles.card} onPointerEnter={event => {
    if (screenshot && event.pointerType === 'mouse') { setRequested(true); setHovered(true); }
  }}
    onPointerLeave={() => setHovered(false)}>
    <ContourCardSurface />
    {screenshot && requested && <span data-contour-preview className={styles.preview} aria-hidden="true"
      data-visible={loaded === screenshot && (hovered || focused)}>
      <img key={screenshot} alt="" src={'/workspace/screenshots/'+screenshot} onLoad={()=>setLoaded(screenshot)}/>
    </span>}
    <Link onFocus={event => {
      if (screenshot && event.currentTarget.matches(':focus-visible')) { setRequested(true); setFocused(true); }
    }}
      onBlur={()=>setFocused(false)} className={styles.cardLink} href={locked ? '/account' : href} prefetch={false}
      aria-label={locked ? label + ' — view account options' : label}>
      <strong>{label}</strong>
      {description && <span>{description}</span>}
      {locked && <span title="Included with Paid Business" aria-hidden="true" className={styles.plan}><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="8" width="12" height="9" rx="2"/><path d="M7 8V6a3 3 0 0 1 6 0v2"/></svg></span>}
    </Link>
    <div className={styles.help}><PageHelp topic={topic}/></div>
  </article>;
}

export default function WorkspaceGrid({cards, role, userId, freeBusiness, screenshots = {}}: {
  screenshots?:Record<string,string>; cards: Cards; role: WorkspaceRole; userId: string; freeBusiness: boolean;
}) {
  const { hidden, save } = useWorkspaceVisibility(userId, role);
  const [editing, setEditing] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const visible = cards.filter(card => !hidden.includes(card.key));
  const available = visible.filter(card => !card.locked);
  const paid = visible.filter(card => card.locked);
  return <>
    <header className={styles.heading}>
      {role === 'middleman' ? <h1>Workspace</h1> : (
        <div className={styles.intro}>
          <h1>Choose a workspace</h1>
          <p>{role === 'owner'
            ? 'Manage your assets, track costs and plan maintenance.'
            : 'View shared assets, manage your registers and explore the marketplace.'}</p>
        </div>
      )}
      <button type="button" className={styles.setting} aria-label="Customise workspace" aria-haspopup="dialog" onClick={() => { setShowInfo(false); setEditing(true); }}>Customise</button>
    </header>
    {editing && <ShareDisclosureDialog className={styles.customiseDialog} title="Customise workspace" titleId="workspace-card-options" descriptionId="workspace-options-description"
      subheader={<div className={styles.subheader}>
        <p id="workspace-options-description">Choose which pages appear in your workspace.</p>
        <button type="button" className={styles.infoButton} aria-label="About workspace access"
          aria-expanded={showInfo} aria-controls="workspace-access-info" onClick={() => setShowInfo(value => !value)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>
          </svg>
        </button>
      </div>}
      closeLabel="Close workspace settings" onClose={() => setEditing(false)}>
      <p id="workspace-access-info" className={styles.accessInfo} hidden={!showInfo}>
        {role === 'business'
          ? 'All businesses have access to these pages and features. Show the ones you use and hide the rest. You can change your choices at any time.'
          : 'Choose the pages you use most. You can show hidden cards again at any time.'}
        {(freeBusiness || role === 'owner') && ' Hidden pages also disappear from Manage. Sign out stays available.'}
      </p>
      <fieldset className={styles.fields} aria-label="Workspace pages">
      <div className={styles.options} data-role={role}>{cards.map(card => <label key={card.key}>
        <span>{card.label}</span><input type="checkbox" checked={!hidden.includes(card.key)} onChange={event => save(event.target.checked ? hidden.filter(key => key !== card.key) : [...hidden, card.key])}/>
      </label>)}</div>
      </fieldset>
      <footer className={styles.editorActions}>
        <button type="button" className={styles.setting} onClick={() => save([])}>Restore defaults</button>
        <button type="button" className={styles.done} onClick={event => event.currentTarget.closest('dialog')?.close()}>Done</button>
      </footer>
    </ShareDisclosureDialog>}
    {visible.length > 0 && <nav className={styles.grid} aria-label="Workspace pages">
      {[...available, ...paid].map(card => <WorkspaceTile key={card.key} label={card.label} href={card.href} locked={card.locked} screenshot={screenshots[card.key]} topic={cardTopic(card.key, role, card.href, freeBusiness)}/>)}
    </nav>}
    {visible.length === 0 && <p>Choose cards in Customise workspace to show them here.</p>}
  </>;
}
