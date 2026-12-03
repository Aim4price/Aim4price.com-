import { financeLabels } from './asset-finance-status';
import { licenceDisplayDate as displayDate, reportDay } from './licence-summary';
import type { ReportRow } from './register-audience-report';

export const financeSections = ['Overview','Follow-ups','Asset list'] as const;
export const financeColumns = {
  Overview:['Metric','Result'],
  'Follow-ups':['Asset','Action','Date'],
  'Asset list':['Asset','Finance status','Financier','Agreement','Balance excl. VAT'],
};
const missing = 'Not recorded';
const currency = new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2});
export function financeDisplayValue(field:string,value:string|number) {
  const monetary = /excl\. VAT$|amount as stated \(R\)$|^Settlement quote amount$|^Facility · /.test(field);
  return monetary && String(value).trim()!=='' && Number.isFinite(Number(value)) ? currency.format(Number(value)) : value;
}
export type FacilityBalance = {name:string; balance:number; date:string | null};

export function pledgeFollowUp(row:ReportRow) {
  if (row.Status !== 'Paid off' || row['Pledged as security?'] !== 'Yes' || reportDay(row['Security release date']) !== null) return '';
  switch (row['Which agreement does it secure?']) {
    case 'This agreement': return 'Awaiting security release';
    case 'Another facility': return '';
    default: return 'Confirm which facility is secured';
  }
}

export function pledgeCaption(row:ReportRow) {
  if (row['Pledged as security?'] !== 'Yes') return '';
  const holder = row['Security holder'];
  const purpose = row['What does it secure?'] === 'Other' ? row['Describe the facility'] : row['What does it secure?'];
  return [holder && holder !== missing ? 'Pledged to '+holder : 'Pledged',
    purpose && purpose !== missing && purpose !== 'Unknown' ? purpose : '',
    pledgeFollowUp(row)].filter(Boolean).join(' · ');
}

export function financeSummaryRows(rows:ReportRow[], date:string, facilities:FacilityBalance[] = []):ReportRow[] {
  const today = reportDay(date);
  if (today === null) throw Error('Invalid finance reporting date.');
  const details:ReportRow[] = [];
  const followups:ReportRow[] = [];
  const facts:ReportRow[] = [];
  const counts = new Map<string,number>();
  let balanceCents = 0;
  let recorded = 0;
  for (const row of rows) {
    const status = String(row.Status);
    counts.set(status,(counts.get(status) ?? 0)+1);
    const active = status === 'Financed';
    const grouped = row['Finance type'] === 'Shared facility';
    const raw = row['Outstanding balance excl. VAT'];
    const hasBalance = active && !grouped && raw !== undefined && String(raw).trim() !== '' && Number.isFinite(Number(raw));
    if (hasBalance) {balanceCents += Math.round(Number(raw)*100); recorded++;}
    for (const [field,value] of Object.entries(row)) {
      if (field==='Asset' || value===missing || value==='') continue;
      if (field==='Outstanding balance excl. VAT' && !hasBalance) continue;
      facts.push({Section:'Asset details',Asset:row.Asset,Detail:field,Value:financeDisplayValue(field,value)});
    }
    const agreement = active || status === 'Paid off';
    details.push({Section:'Asset list',Asset:row.Asset,'Finance status':status,
      Financier:agreement ? row.Financier ?? missing : '—',Agreement:agreement ? row.Agreement ?? missing : '—',
      'Balance excl. VAT':!active ? '—' : grouped ? 'Shared facility' : hasBalance ? currency.format(Number(raw)) : missing});
    function follow(action:string, date?:string|number) {
      followups.push({Section:date || action.startsWith('Waiting for') || action==='Awaiting security release' ? 'Follow-ups' : 'To confirm',Asset:row.Asset,Action:action,Date:date ? displayDate(date) : '—',SortDate:date ?? '9999-12-31'});
    }
    if (row['Follow-up']==='Waiting for information') {
      const review=reportDay(row['Review date'])!==null ? String(row['Review date']) : undefined;
      const details=[row['Information needed'],row['Waiting for'],row['Expected from']].filter(v=>v && v!==missing).join(' · ') || 'information';
      follow((review && review<=date ? 'Review due · ' : 'Waiting for · ')+details,review);
    }
    if (status === 'Unknown') follow('Confirm finance status');
    const securityAction = pledgeFollowUp(row);
    if (securityAction) follow(securityAction);
    if (row['Pledged as security?']==='Yes' && (!row['Security holder'] || row['Security holder']===missing)) follow('Confirm security holder');
    if (!active) continue;
    if (!grouped && !hasBalance) follow('Record outstanding balance');
    if (hasBalance && reportDay(row['Balance as at'])===null) follow('Record statement date');
    const payment = reportDay(row['Next payment due']);
    if (payment!==null && payment<=today+30*86400000) follow(payment<today ? 'Check last payment' : 'Payment due',row['Next payment due']);
    for (const [field,label] of [['Agreement end date','Agreement end'],['Settlement quote expiry','Settlement quote']]) {
      const day=reportDay(row[field]);
      if (day === null || day > today + 90*86400000) continue;
      follow(label+(day < today ? (field==='Agreement end date' ? ' date passed' : ' expired') : (field==='Agreement end date' ? ' approaching' : ' expires')),row[field]);
    }
  }
  const metric=(Metric:string,Result:number|string):ReportRow=>({Section:'Overview',Metric,Result});
  const byName=(a:ReportRow,b:ReportRow)=>String(a.Asset).localeCompare(String(b.Asset),'en-ZA',{numeric:true});
  const overview=[metric('Total assets',rows.length),...Object.values(financeLabels).map(status=>metric(status,counts.get(status) ?? 0)),
    metric('Assets with a recorded individual balance',recorded),metric('Recorded individual balances excl. VAT',recorded ? currency.format(balanceCents/100) : missing)];
  for (const facility of facilities) {
    overview.push(metric('Facility · '+facility.name+' · '+displayDate(facility.date),currency.format(facility.balance)));
  }
  return [...overview,...followups.sort((a,b)=>String(a.SortDate).localeCompare(String(b.SortDate)) || byName(a,b))
    .map(({SortDate,...row})=>row),...details.sort(byName),...facts.sort(byName)];
}
