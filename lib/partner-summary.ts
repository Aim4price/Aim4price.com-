import {financeSections,financeColumns} from './finance-summary';
import {licenceSections,licenceColumns,licenceHighlights,licenceTables} from './licence-summary';
import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

export function partnerSummary(audience:Audience,rows:ReportRow[]) {
  if (audience === 'Financier') {
    const followups=rows.filter(r=>r.Section==='Follow-ups');
    return {
      title:'Finance summary', subtitle:'Finance status, agreements and balances',
      empty:'No finance follow-ups for this selection.',
      highlights:[{label:'Financed',count:Number(rows.find(r=>r.Metric==='Financed')?.Result ?? 0)},
        {label:'Follow-ups',count:followups.length}],
      sections:financeSections.map(name=>({name,columns:financeColumns[name],groups:
        name==='Follow-ups' && !followups.length ? [] : [{title:{Overview:'Finance breakdown','Follow-ups':'Items to review','Asset list':'Assets'}[name],
          rows:rows.filter(r=>r.Section===name)}]})),
    };
  }
  if (audience === 'Licence renewal partner') return {
    title:'Licence summary',subtitle:'Registration, expiry dates and renewals',empty:'No expired licences, upcoming renewals or submissions to follow up.',
    highlights:licenceHighlights(rows),
    sections:licenceSections.map(name=>({name,columns:licenceColumns[name],groups:licenceTables(rows,name)})),
  };
  return null;
}
