import {bookVatLabel} from './accounting-paperwork';
import type {AssetRegisterItem} from './asset-register-db';
import {registerAssetFacts} from './asset-display-details';
import {assetFieldRules} from './asset-field-rules';
import type {ReportRow, ReportTopic} from './register-audience-report';

const missing = 'Not available';

export function ownerAssetDetails(row:ReportRow, asset:AssetRegisterItem) {
  const rules = assetFieldRules(asset.kind,asset.specsJson);
  if (!rules.serial) delete row['Serial / VIN'];
  if (!rules.replacement) delete row['Replacement value excl. VAT'];
  if (!rules.licensed && row['Licence status']==='Unknown') row['Licence status']='Not applicable';
  delete row.Year;
  delete row.Usage;
  delete row.Condition;
  for (const fact of registerAssetFacts(asset)) row[fact.label]=fact.value;
  if (rules.year && !row[rules.yearLabel]) row[rules.yearLabel]=missing;
  if (rules.condition && !row.Condition) row.Condition=missing;
  if (asset.lastKnownLocationText) row.Location=asset.lastKnownLocationText;
  if (asset.note) row.Notes=asset.note;
  if (asset.financeNote) row['Finance note']=asset.financeNote;
  if (asset.specsJson.valuationLastUpdatedAt || asset.specsJson.valuation_last_updated_at)
    row['Valuation date']=String(asset.specsJson.valuationLastUpdatedAt || asset.specsJson.valuation_last_updated_at);
  row.Photos=asset.photos.length;
}

export function ownerOverview(assets:ReportRow[], topics:ReportTopic[], date:string):ReportRow[] {
  const overview:ReportRow[]=[{Section:'Overview',Metric:'Assets',Count:assets.length}];
  const deadlines:ReportRow[]=[];
  const gaps=new Map<number,string[]>();
  const horizon=new Date(date+'T00:00:00Z');
  horizon.setUTCDate(horizon.getUTCDate()+30);
  const until=horizon.toISOString().slice(0,10);
  function total(label:string,rows:ReportRow[],key:string) {
    const values=rows.map(row=>row[key]).filter(v=>v!==undefined && v!=='' && Number.isFinite(Number(v)));
    if(values.length) overview.push({Section:'Overview',Metric:label,Count:'R '+values.reduce<number>((sum,v)=>sum+Number(v),0).toLocaleString('en-ZA',{maximumFractionDigits:2})});
  }
  function due(row:ReportRow,label:string,value:string|number) {
    if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value>until) return;
    deadlines.push({Section:'Overview',Metric:row.Asset+' · '+label+(value<date?' (past due)':''),Count:value});
  }
  function gap(index:number,row:ReportRow,labels:string[]) {
    const missingLabels=labels.filter(label=>row[label]===missing);
    if(missingLabels.length) gaps.set(index,[...(gaps.get(index) ?? []),...missingLabels]);
  }
  for(const label of ['Current value excl. VAT','Current value incl. VAT','Replacement value excl. VAT']) total(label,assets,label);
  for(const [i,row] of assets.entries()) gap(i,row,['Serial / VIN','Year','Year installed','Year built','Year completed','Condition']);
  for(const topic of topics) {
    if(topic.name==='Accounting') {
      const bases = new Set(topic.rows.map(row=>bookVatLabel(row['Carrying amount VAT basis'])));
      for(const basis of bases) total('Recorded carrying amounts · '+basis,
        topic.rows.filter(row=>bookVatLabel(row['Carrying amount VAT basis'])===basis),'Carrying amount');
    }
    if(topic.name==='Finance') total('Recorded asset-specific balances excl. VAT',topic.rows,'Outstanding balance excl. VAT');
    if(topic.name==='Insurance') total('Individual sums insured excl. VAT',topic.rows,'Individual sum insured excl. VAT');
    for(const [i,row] of topic.rows.entries()) {
      if(topic.name==='Insurance' && row.Status==='Insured') {
        due(row,'Policy renewal',row.Renewal);
        gap(i,row,['Insurer','Policy','Renewal','Sum insured as recorded']);
      } else if(topic.name==='Licensing' && ['Licensed','Expired'].includes(String(row.Status))) {
        due(row,'Licence expiry',row.Expiry);
        gap(i,row,['Registration','Expiry']);
      } else if(topic.name==='Finance' && row.Status==='Financed') {
        due(row,'Agreement end',row['Agreement end date']===missing ? row['Recorded settlement / expiry date'] : row['Agreement end date']);
        due(row,'Settlement quote expiry',row['Settlement quote expiry']);
        gap(i,row,['Financier','Agreement','Outstanding balance excl. VAT']);
      } else if(topic.name==='Accounting' && row['Accounting treatment']==='Fixed asset') {
        gap(i,row,['Carrying amount','Book figure date']);
      }
    }
  }
  deadlines.sort((a,b)=>String(a.Count).localeCompare(String(b.Count)));
  overview.push({Section:'Overview',Metric:'Past-due dates',Count:deadlines.filter(row=>String(row.Count)<date).length},
    {Section:'Overview',Metric:'Dates due in the next 30 days (including today)',Count:deadlines.filter(row=>String(row.Count)>=date).length},
    {Section:'Overview',Metric:'Assets with missing information',Count:gaps.size});
  return [...overview,...deadlines.map(row=>({...row,Section:'Dates to review'})),
    ...Array.from(gaps,([i,labels])=>({Section:'Missing information',Metric:assets[i].Asset,Count:labels.join(', ')}))];
}
