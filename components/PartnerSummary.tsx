'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { partnerSummary } from '../lib/partner-summary';
import register from '../app/asset-register/page.module.css';
import styles from './LicenceSummary.module.css';

export default function PartnerSummary({summary}:{summary:NonNullable<ReturnType<typeof partnerSummary>>}) {
  const [index, setIndex] = useState(0);
  const {name:section,columns,groups:tables} = summary.sections[index];
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function navigate(event:KeyboardEvent<HTMLButtonElement>, index:number) {
    const end = summary.sections.length - 1;
    const next = {ArrowRight:(index + 1) % (end + 1), ArrowLeft:(index + end) % (end + 1), Home:0, End:end}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setIndex(next);
    tabs.current[next]?.focus();
  }

  return <div className={styles.content}>
    <div className={register.summarySectionTabs+' '+styles.tabs} role="tablist" aria-label={summary.title+' sections'}>
      {summary.sections.map(({name},index) => <button type="button" key={name} role="tab" id={id+'-tab-'+index}
        ref={el => { tabs.current[index] = el; }} aria-controls={id+'-panel'} aria-selected={section === name}
        tabIndex={section === name ? 0 : -1} onClick={() => setIndex(index)} onKeyDown={e => navigate(e,index)}
        className={register.summarySectionTab+' '+(section === name ? register.summarySectionTabActive : '')}>{name}</button>)}
    </div>
    <div role="tabpanel" id={id+'-panel'} aria-labelledby={id+'-tab-'+index} className={styles.panel} tabIndex={0}>
      {section === 'Overview' && <dl className={styles.highlights}>{summary.highlights.map(metric =>
        <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.count}</dd></div>)}</dl>}
      {tables.map(group => <section className={styles.group} key={group.title}>
        <header><h3>{group.title}</h3>{section !== 'Overview' && <small>{group.rows.length} {(section === 'Follow-ups' || section === 'Asset details') ? (group.rows.length === 1 ? 'item' : 'items') : group.rows.length === 1 ? 'asset' : 'assets'}</small>}</header>
        {group.rows.length ? <table className={section === 'Overview' ? styles.counts : styles.details} aria-label={group.title}>
          <thead><tr>{columns.map(col => <th scope="col" key={col}>{col}</th>)}</tr></thead>
          <tbody>{group.rows.map((row,i) => <tr key={i}>{columns.map((col,j) => j === 0
            ? <th key={col} scope="row">{row[col]}</th> : <td data-label={col} key={col}>{row[col]}</td>)}</tr>)}</tbody>
        </table> : <p>No assets in this selection.</p>}
      </section>)}
      {!tables.length && <p className={styles.empty}>{summary.empty}</p>}
    </div>
  </div>;
}
