import {financeSections,financeColumns} from './finance-summary';
import {licenceSections,licenceColumns,licenceHighlights,licenceTables} from './licence-summary';
import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

type RecordAudience = 'Insurer' | 'Accountant';
const recordColumns = {
  Insurer: ['Asset','Status','Confirmed cover','Cover terms','Usual location','Renewal'],
  Accountant: ['Asset','Treatment','Book date','Carrying amount','VAT basis','Disposal date'],
};
export function recordSummaryRows(audience:RecordAudience,metrics:ReportRow[],assets:ReportRow[]):ReportRow[] {
  const rows = metrics.map((row):ReportRow=>row.Action
    ? {Section:row.Date==='To confirm' ? 'To confirm' : 'Follow-ups',Asset:row.Asset,Action:row.Action,Date:row.Date}
    : {Section:'Overview',Metric:row.Metric,Result:row.Count});
  const cell=(row:ReportRow,key:string)=>row[key] ?? '—';
  for (const row of assets) {
    rows.push(audience==='Insurer' ? {Section:'Asset list',Asset:row.Asset,Status:row.Status,
      'Confirmed cover':cell(row,'Confirmed cover type'),'Cover terms':Object.entries(row).filter(([k])=>k.startsWith('Cover terms · ')).map(([k,v])=>k.slice('Cover terms · '.length)+' · '+v).join(' | ') || '—','Usual location':cell(row,'Usual location'),Renewal:cell(row,'Renewal')} :
      {Section:'Asset list',Asset:row.Asset,Treatment:row['Accounting treatment'],'Book date':cell(row,'Book figure date'),
        'Carrying amount':cell(row,'Carrying amount'),'VAT basis':cell(row,'Carrying amount VAT basis'),'Disposal date':cell(row,'Disposal date')});
  }
  return rows;
}

export function partnerSummary(audience:Audience,rows:ReportRow[]) {
  if (audience === 'Insurer' || audience === 'Accountant') {
    const insurance = audience === 'Insurer';
    const bySection = (name:string)=>rows.filter(row=>row.Section===name);
    return {title:insurance ? 'Insurance summary' : 'Accounting summary',subtitle:insurance ? 'Cover and renewals' : 'Treatment and book value',
      empty:'No follow-ups for this selection.',
      highlights:[{label:'Assets',count:bySection('Asset list').length},{label:'Follow-ups',count:bySection('Follow-ups').length}],
      sections:(['Overview','Follow-ups',...(bySection('To confirm').length ? ['To confirm' as const] : []),'Asset list'] as const).map(name=>({name,columns:name==='Asset list' ? recordColumns[audience] : financeColumns[name==='To confirm' ? 'Follow-ups' : name],
        groups:name==='Follow-ups' && !bySection(name).length ? [] : [{title:name==='Overview'?'Breakdown':name==='Follow-ups'?'Items to review':'Assets',rows:bySection(name)}]}))};
  }
  if (audience === 'Financier') {
    const followups=rows.filter(r=>r.Section==='Follow-ups');
    return {
      title:'Finance summary', subtitle:'Agreements and security',
      empty:'No finance follow-ups for this selection.',
      highlights:[{label:'Financed',count:Number(rows.find(r=>r.Metric==='Financed')?.Result ?? 0)},
        {label:'Follow-ups',count:followups.length}],
      sections:[...financeSections.map(name=>({name,columns:financeColumns[name],groups:
        name==='Follow-ups' && !followups.length ? [] : [{title:{Overview:'Finance breakdown','Follow-ups':'Items to review','Asset list':'Assets'}[name],
          rows:rows.filter(r=>r.Section===name)}]})),
        ...(rows.some(r=>r.Section==='To confirm') ? [{name:'To confirm',columns:financeColumns['Follow-ups'],groups:[{title:'Information to confirm',rows:rows.filter(r=>r.Section==='To confirm')}]}] : []),
        {name:'Asset details',columns:['Asset','Detail','Value'],groups:[{title:'Recorded details',rows:rows.filter(r=>r.Section==='Asset details')}]}],
    };
  }
  if (audience === 'Licence renewal partner') return {
    title:'Licence summary',subtitle:'Registration, expiry dates and renewals',empty:'No expired licences, upcoming renewals or submissions to follow up.',
    highlights:licenceHighlights(rows),
    sections:[...licenceSections.map(name=>({name,columns:licenceColumns[name],groups:licenceTables(rows,name)})),
      ...(rows.some(r=>r.Section==='Follow-ups')?[{name:'Follow-ups',columns:financeColumns['Follow-ups'],groups:[{title:'Items to review',rows:rows.filter(r=>r.Section==='Follow-ups')}]}]:[])],
  };
  return null;
}
