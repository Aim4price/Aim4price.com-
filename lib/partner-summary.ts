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
    ? {Section:'Items to review',Asset:row.Asset,Action:row.Action,Date:row.Date}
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
    const reviews=bySection('Items to review');
    return {title:insurance ? 'Insurance summary' : 'Accounting summary',subtitle:insurance ? 'Cover and renewals' : 'Treatment and book value',
      empty:'No items to review.',
      highlights:[{label:'Assets',count:bySection('Asset list').length},...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:name==='Asset list' ? recordColumns[audience] : financeColumns[name],
        groups:[{title:name==='Overview'?'Breakdown':name==='Items to review'?'Items to review':'Assets',rows:bySection(name)}]}))};
  }
  if (audience === 'Financier') {
    const reviews=rows.filter(r=>r.Section==='Items to review');
    return {
      title:'Finance summary', subtitle:'Agreements and security',
      empty:'No finance items to review.',
      highlights:[{label:'Financed',count:Number(rows.find(r=>r.Metric==='Financed')?.Result ?? 0)},
        ...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:[...financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:financeColumns[name],groups:[{title:{Overview:'Finance breakdown','Items to review':'Items to review','Asset list':'Assets'}[name],
          rows:rows.filter(r=>r.Section===name)}]})),
        {name:'Asset details',columns:['Asset','Detail','Value'],groups:[{title:'Recorded details',rows:rows.filter(r=>r.Section==='Asset details')}]}],
    };
  }
  if (audience === 'Licence renewal partner') return {
    title:'Licence summary',subtitle:'Registration, expiry dates and renewals',empty:'No expired licences, upcoming renewals or submissions to follow up.',
    highlights:licenceHighlights(rows),
    sections:licenceSections.map(name=>({name,columns:licenceColumns[name],groups:licenceTables(rows,name)})),
  };
  return null;
}
