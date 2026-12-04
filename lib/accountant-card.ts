import {savedDetail} from './asset-display-details';
import {bookVatLabel} from './accounting-paperwork';
import {licenceDisplayDate} from './licence-summary';
import type {ReportRow} from './register-audience-report';

const rand = new Intl.NumberFormat('en-GB', {maximumFractionDigits:2});
function money(value:unknown) {
  const text=savedDetail(value);
  return text && Number.isFinite(Number(text)) ? 'R '+rand.format(Number(text)).replaceAll(',', ' ') : '';
}
function vat(value:unknown) {
  return bookVatLabel(value).replace('Excluding VAT','Excl. VAT').replace('Including VAT','Incl. VAT');
}
function amount(row:ReportRow,key:string,basis:string) {
  const value=money(row[key]);
  return value && value+' · '+vat(row[basis]);
}

export function accountantCard(row:ReportRow) {
  const complete=money(row['Carrying amount']);
  const draft=money(row['Draft carrying amount']);
  const applies=Object.hasOwn(row,'Carrying amount');
  const draftOnly=applies && !complete && (Boolean(draft) || row['Book figure status']==='Draft');
  const date=savedDetail(row[ draftOnly ? 'Draft reporting date' : 'Book figure date']);
  const basis=complete ? vat(row['Carrying amount VAT basis']) : draftOnly && draft ? vat(row['Draft carrying amount VAT basis']) : '';
  const disposed=row['Disposal status']==='Disposed' || !savedDetail(row['Disposal status']) && Boolean(savedDetail(row['Disposal date']));
  let status=disposed ? 'Disposed' : savedDetail(row['Disposal status']);
  if (!disposed && row['Still in use?']==='Yes') status=row['Fully depreciated?']==='Yes' ? 'Fully depreciated · Still in use' : 'In use';
  if (!disposed && row['Still in use?']==='No') status='No longer in use';
  return {
    summary:[savedDetail(row['Accounting treatment']),savedDetail(row['Asset class']),status].filter(Boolean).join(' · '),
    valueLabel:draftOnly ? 'Draft carrying amount' : 'Carrying amount',
    value:complete || (draftOnly ? draft || 'Draft · Amount missing' : applies ? 'Not recorded' : 'Not applicable'),
    date:[basis,date && licenceDisplayDate(date)].filter(Boolean).join(' · '),
    needsBooks:applies && !complete,
  };
}

// The audience report already applies the owner's conditional questions and the report date.
export function accountingRows(row:ReportRow) {
  const fact=(key:string,label:string,icon:string,value=savedDetail(row[key]))=>({key,label,icon,value});
  const acquired=savedDetail(row['Acquisition date']);
  const purchaseBasis=row['Purchase VAT basis'];
  const gross=purchaseBasis==='Including VAT' && money(row['Purchase amount incl. VAT']);
  const net=money(row['Acquisition cost excl. VAT']);
  const acquisition=gross ? gross+' · Incl. VAT' : net && net+' · '+vat(purchaseBasis);
  const purchase=[
    fact('Acquisition date','Acquired','year',acquired && licenceDisplayDate(acquired)),
    fact('Supplier','Supplier','sharedBy'),fact('Accounting reference','Accounting reference','registration'),
  ];
  const primary=[fact('Serial / VIN','Serial / VIN','serial'),fact('Acquisition cost excl. VAT','Acquisition cost','finance',acquisition)];
  if (Object.hasOwn(row,'Accumulated depreciation')) primary.push(fact('Accumulated depreciation','Accumulated depreciation','finance',amount(row,'Accumulated depreciation','Depreciation VAT basis')));
  if (Object.hasOwn(row,'Depreciation method')) primary.push(fact('Depreciation method','Depreciation method','calculator',
    row['Depreciation method']==='Other' ? savedDetail(row['Method name']) || 'Other' : savedDetail(row['Depreciation method'])));
  const life=savedDetail(row['Useful life in years']);
  if (Object.hasOwn(row,'Useful life in years')) primary.push(fact('Useful life in years','Useful life','year',life && life+(Number(life)===1?' year':' years')));
  const extra = [
    'Does depreciation apply?','Available for use','Depreciation start date','Annual rate (%)','Expected lifetime units','Unit of measure',
    'Residual value','Purchase figure','Disposal date','Disposal proceeds','Disposal reference','Accounting note','Book figure status',
    'Draft reporting date','Draft carrying amount','Draft accumulated depreciation',
  ];
  const bases:Record<string,string>={'Residual value':'Residual value VAT basis','Disposal proceeds':'Disposal proceeds VAT basis',
    'Draft carrying amount':'Draft carrying amount VAT basis','Draft accumulated depreciation':'Draft depreciation VAT basis'};
  const more=extra.flatMap(key=>{
    let value=savedDetail(row[key]);
    if (!value) return [];
    if (bases[key]) value=amount(row,key,bases[key]);
    if (/date$|Available for use/.test(key)) value=licenceDisplayDate(value);
    if (key==='Annual rate (%)') value+='%';
    return [fact(key,key,bases[key]?'finance':'info',value)];
  });
  return {purchase,primary,more};
}
