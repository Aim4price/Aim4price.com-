import {formatAssetCardPrice} from './pricing-vat';
import {savedDetail} from './asset-display-details';
import { financeLabels, ownFinancePledge, pledgePurpose, pledgeQuestion } from './asset-finance-status';
import { licenceDisplayDate as displayDate, reportDay } from './licence-summary';
import type { ReportRow } from './register-audience-report';

export const financeSections = ['Overview','Items to review','Asset list'] as const;
export const financeColumns = {
  Overview:['Metric','Result'],
  'Items to review':['Asset','Action','Date'],
  'Asset list':['Asset','Finance status','Financier','Agreement','Balance excl. VAT'],
};
const missing = 'Not available';
const valuationDateFormat = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});
const currency = new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2});
export function financeDisplayValue(field:string,value:string|number) {
  const monetary = /excl\. VAT$|amount as stated \(R\)$|^Settlement quote amount$|^Facility · /.test(field);
  return monetary && String(value).trim()!=='' && Number.isFinite(Number(value)) ? currency.format(Number(value)) : value;
}
export type FacilityBalance = {id?:string; name:string; balance:number; date:string | null};

export function financeAmount(value:unknown):number|null {
  if ((typeof value!=='string' && typeof value!=='number') || String(value).trim()==='') return null;
  const amount=Number(value);
  return Number.isFinite(amount) && amount>=0 ? amount : null;
}

type FinanceGap = {field:string; prompt:string; caption:string};

/** Keep the asset valuation, individual debt and shared facility figures distinct. */
export function financeCardDetails(row:ReportRow, facilities:FacilityBalance[] = []) {
  const status=String(row.Status || 'Unknown');
  const grouped=row['Finance type']==='Shared facility';
  const balanceField='Outstanding balance excl. VAT';
  const settlementField='Confirmed settlement date';
  const settled=savedDetail(row[settlementField]);
  const balance=financeAmount(row[balanceField]);
  const balanceDate=savedDetail(row['Balance as at']);
  const statusLabel=status==='Unknown' ? 'Finance status to confirm' : status;
  const summary=[statusLabel,
    savedDetail(row.Financier),savedDetail(row['Serial / VIN'])].filter(Boolean).join(' · ');
  let position='';
  let expandedSummary=statusLabel;
  let balanceAsAt='';
  let gap:FinanceGap|undefined;
  if (status==='Unknown') {
    gap={field:'Status',prompt:'Confirm finance status',caption:''};
  } else if (status==='Paid off') {
    if (settled) {
      const date=displayDate(settled);
      position='Paid off on '+date;
      expandedSummary+=' · '+date;
    } else gap={field:settlementField,prompt:'Add paid-off date',caption:'Paid-off date to confirm'};
  } else if (status==='Financed' && grouped) {
    const facility=facilities.length===1 ? facilities[0] : undefined;
    position=facility ? 'Shared facility balance '+currency.format(facility.balance) : 'Shared facility';
    expandedSummary+=' · '+position;
    if (facility?.date) balanceAsAt=displayDate(facility.date);
  } else if (status==='Financed' && Object.hasOwn(row,balanceField)) {
    if (balance!==null) {
      const amount=currency.format(balance);
      const cardAmount=Number.isInteger(balance) ? formatAssetCardPrice(balance,false) : amount;
      position='Outstanding balance · '+cardAmount+' excl. VAT';
      expandedSummary+=' · '+cardAmount+' outstanding excl. VAT';
      if (balanceDate) balanceAsAt=displayDate(balanceDate);
      if (!balanceDate) gap={field:'Balance as at',prompt:'Add statement date',caption:'Statement date to confirm'};
    } else gap={field:balanceField,prompt:'Add outstanding balance',caption:'Outstanding balance to confirm'};
  }
  if (!gap && (status==='Paid off' || status==='Financed')) {
    if (Object.hasOwn(row,'Financier') && !savedDetail(row.Financier)) gap={field:'Financier',prompt:'Add financier',caption:''};
    else if (Object.hasOwn(row,'Agreement') && !savedDetail(row.Agreement)) gap={field:'Agreement',prompt:'Add agreement reference',caption:''};
  }
  if (balanceAsAt) position+=' · As at '+balanceAsAt;
  const ordered=['Asset valuation excl. VAT','Replacement price excl. VAT','Valuation date','Serial / VIN','Status','Financier','Agreement',settlementField,'Finance type',balanceField,'Balance as at',
    'Monthly instalment excl. VAT','Instalment excl. VAT','Payment frequency','Payment schedule','Agreement end date',
    'Settlement quote amount','Settlement quote expiry'];
  const essentials=new Set(['Make','Model','Year','Registration','Finance type','Pledged as security?','Replacement price excl. VAT','Financier','Agreement',...(status==='Paid off' ? [settlementField] : []),
    ...(status==='Financed' && !grouped ? [balanceField,'Balance as at'] : [])]);
  const facts:[string,string|number][]=[];
  for (const key of new Set([...ordered,...Object.keys(row)])) {
    if (key==='Asset' || key==='Documents' || key.startsWith('Facility · ') || key.startsWith('Facility balance date · ')) continue;
    if (grouped && key==='Outstanding balance excl. VAT') continue;
    const cell=row[key];
    if (cell===undefined || (key!=='Status' && !savedDetail(cell) && !essentials.has(key))) continue;
    const replacement=key==='Replacement price excl. VAT' ? financeAmount(cell) : null;
    let value=replacement!==null && Number.isInteger(replacement) ? formatAssetCardPrice(replacement,false) : financeDisplayValue(key,cell);
    if (key==='Valuation date' && typeof cell==='string' && /^\d{4}-\d{2}-\d{2}T/.test(cell) && Number.isFinite(Date.parse(cell))) {
      value=valuationDateFormat.format(new Date(cell));
    } else if (/date|as at|expiry|payment due/i.test(key) && reportDay(cell)!==null) value=displayDate(cell);
    facts.push([key,value]);
  }
  const additionalFacilities=facilities.map(f=>['Facility · '+f.name,currency.format(f.balance)+(f.date ? ' · '+displayDate(f.date) : '')] as [string,string]);
  facts.splice(Math.min(5,facts.length),0,...additionalFacilities);
  return {summary,pledge:pledgeCaption(row),position,expandedSummary,balanceAsAt,gap,facts};
}

function reportedPledgePurpose(row: ReportRow) {
  const purpose = savedDetail(row[pledgeQuestion]) || savedDetail(row['What does it secure?']);
  return pledgePurpose(purpose, savedDetail(row['Which agreement does it secure?']));
}

export function pledgeFollowUp(row:ReportRow) {
  if (row.Status !== 'Paid off' || row['Pledged as security?'] !== 'Yes' || reportDay(row['Security release date']) !== null) return '';
  return reportedPledgePurpose(row) === ownFinancePledge ? 'Awaiting security release' : '';
}

export function pledgeCaption(row:ReportRow, describePurpose=false) {
  if (row['Pledged as security?'] !== 'Yes') return '';
  const holder = savedDetail(row['Security holder']);
  const purpose = reportedPledgePurpose(row);
  const description = purpose === 'Another loan or facility' ? savedDetail(row['Describe the facility']) : '';
  const detail = description || (purpose === 'An overdraft' ? 'Overdraft' : purpose);
  const pledge = holder ? 'Pledged to '+holder : 'Pledged';
  const followUp = pledgeFollowUp(row);
  if (describePurpose && detail && !holder) {
    const subject = description || detail.toLowerCase();
    return ['Pledged for '+subject,followUp].filter(Boolean).join(' · ');
  }
  return [pledge,detail,followUp].filter(Boolean).join(' · ');
}

export function financeSummaryRows(rows:ReportRow[], date:string, facilities:FacilityBalance[] = [],showIndividualFigures=true):ReportRow[] {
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
      'Balance excl. VAT':!active ? '—' : grouped ? 'Shared facility' : !showIndividualFigures ? 'Not shared' : hasBalance ? currency.format(Number(raw)) : missing});
    function follow(action:string, date?:string|number) {
      followups.push({Section:'Items to review',Asset:row.Asset,Action:action,Date:date ? displayDate(date) : '—',SortDate:date ?? '9999-12-31'});
    }
    const securityAction = pledgeFollowUp(row);
    if (securityAction) follow(securityAction);
    if (!active) continue;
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
  const overview=[metric('Total assets',rows.length),...Object.values(financeLabels).map(status=>metric(status,counts.get(status) ?? 0))];
  if (showIndividualFigures) overview.push(metric('Assets with a recorded individual balance',recorded),
    metric('Recorded individual balances excl. VAT',recorded ? currency.format(balanceCents/100) : missing));
  for (const facility of facilities) {
    overview.push(metric('Facility · '+facility.name+' · '+displayDate(facility.date),currency.format(facility.balance)));
  }
  return [...overview,...followups.sort((a,b)=>String(a.SortDate).localeCompare(String(b.SortDate)) || byName(a,b))
    .map(({SortDate,...row})=>row),...details.sort(byName),...facts.sort(byName)];
}
