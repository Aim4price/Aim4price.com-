'use client';

import { useDialogPageSize } from './asset-register/useDialogPageSize';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { partnerSummary } from '../lib/partner-summary';
import register from '../app/asset-register/page.module.css';
import styles from './LicenceSummary.module.css';

export default function PartnerSummary({summary}:{summary:NonNullable<ReturnType<typeof partnerSummary>>}) {
  const [selectedIndex, setIndex] = useState(0);
  const index = Math.min(selectedIndex, summary.sections.length - 1);
  const {name:section,columns,groups:tables} = summary.sections[index];
  const finance = summary.title==='Finance summary';
  const [firstRow,setFirstRow] = useState(0);
  const layout=useDialogPageSize(finance,section==='Overview' ? 42 : 78,section==='Overview' ? 450 : 380,8);
  const total=tables[0]?.rows.length ?? 0;
  const pages=Math.max(1,Math.ceil(total/layout.size));
  const page=Math.min(Math.floor(firstRow/layout.size),pages-1);
  const first=page*layout.size;
  function selectTab(next:number) {setIndex(next);setFirstRow(0);}
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function navigate(event:KeyboardEvent<HTMLButtonElement>, index:number) {
    const end = summary.sections.length - 1;
    const next = {ArrowRight:(index + 1) % (end + 1), ArrowLeft:(index + end) % (end + 1), Home:0, End:end}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(next);
    tabs.current[next]?.focus();
  }

  return <div ref={layout.ref} className={styles.content} data-finance={finance || undefined}>
    <div className={register.summarySectionTabs+' '+styles.tabs} role="tablist" aria-label={summary.title+' sections'}>
      {summary.sections.map(({name},index) => <button type="button" key={name} role="tab" id={id+'-tab-'+index}
        ref={el => { tabs.current[index] = el; }} aria-controls={id+'-panel'} aria-selected={section === name}
        tabIndex={section === name ? 0 : -1} onClick={() => selectTab(index)} onKeyDown={e => navigate(e,index)}
        className={register.summarySectionTab+' '+(section === name ? register.summarySectionTabActive : '')}>{name}</button>)}
    </div>
    <div role="tabpanel" id={id+'-panel'} aria-labelledby={id+'-tab-'+index} className={styles.panel} tabIndex={0}>
      {section === 'Overview' && <dl className={styles.highlights}>{summary.highlights.map(metric =>
        <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.count}</dd></div>)}</dl>}
      {tables.map(group => <section className={styles.group} key={group.title}>
        <header><h3>{group.title}</h3>{section !== 'Overview' && <small>{group.rows.length} {(section === 'Items to review' || section === 'Asset details') ? (group.rows.length === 1 ? 'item' : 'items') : group.rows.length === 1 ? 'asset' : 'assets'}</small>}</header>
        {group.rows.length ? <table className={section === 'Overview' ? styles.counts : styles.details} aria-label={group.title}>
          <thead><tr>{columns.map(col => <th scope="col" key={col}>{col}</th>)}</tr></thead>
          <tbody>{(finance ? group.rows.slice(first,first+layout.size) : group.rows).map((row,i) => <tr key={i}>{columns.map((col,j) => j === 0
            ? <th key={col} scope="row">{row[col]}</th> : <td data-label={col} key={col}>{row[col]}</td>)}</tr>)}</tbody>
        </table> : <p>No assets in this selection.</p>}
      </section>)}
      {finance && pages>1 && <nav aria-label="Summary pages" className={styles.paging}>
        <button type="button" className={register.secondaryButton} disabled={page===0} onClick={()=>setFirstRow(first-layout.size)}>Previous</button>
        <span aria-live="polite">{page+1} of {pages}</span>
        <button type="button" className={register.secondaryButton} disabled={page+1>=pages} onClick={()=>setFirstRow(first+layout.size)}>Next</button>
      </nav>}
      {!tables.length && <p className={styles.empty}>{summary.empty}</p>}
    </div>
  </div>;
}
