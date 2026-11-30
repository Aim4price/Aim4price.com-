import {assetFieldRules} from '../../lib/asset-field-rules';
import PropertyAreaField from './PropertyAreaField';
import AssetChoiceCards from './AssetChoiceCards';
import { GENERAL_ASSET_CATEGORIES, PROPERTY_ASSET_SUBTYPES, STOCK_ASSET_SUBTYPES, normalizePropertyAssetSubtype } from '../../lib/general-asset-catalogue';

type Choice = readonly [string,string];
const use: Choice[] = [['business','Business use'],['home','Personal use'],['mixed','Mixed use']];
const mobility: Choice[] = [['premises','One site'],['portable','Portable'],['moves_between_locations','Moves between sites'],['fixed','Fixed']];
const interest: Choice[] = [['owned_occupied','Owner-occupied'],['owned_let','Let to tenants'],['leased_occupied','Rented'],['tenant_improvement','Improvements only'],['unknown','Not sure']];
const basis: Choice[] = [['purchase_cost','Acquisition cost'],['replacement_cost','Replacement cost'],['selling_price','Selling price'],['market_value','Market value'],['other','Another basis'],['unknown','Not sure']];
const movement: Choice[] = [['one_location','One site'],['multiple_locations','Multiple sites'],['regular_transit','Often in transit'],['seasonal_locations','Moves seasonally'],['unknown','Not sure']];
const fact: Choice[] = [['yes','Yes'],['no','No'],['unknown','Not sure']];

export function subtypeKey(kind:string) {
  return kind === 'property' ? 'propertyAssetSubtype' : kind === 'stock' ? 'stockAssetSubtype' : 'generalAssetCategory';
}
export function readClassification(specs:Record<string,unknown>, key:string) {
  const snake = key.replace(/[A-Z]/g, char=>'_'+char.toLowerCase());
  const raw = specs[key] ?? specs[snake];
  return key === 'propertyAssetSubtype' ? normalizePropertyAssetSubtype(raw) : String(raw ?? '');
}
export default function MobileClassificationFields({kind,specs,onChange,className}:{
  kind:string; specs:Record<string,unknown>; onChange:(key:string,value:string)=>void; className:string;
}) {
  if (!['property','stock','manual'].includes(kind)) return null;
  const key = subtypeKey(kind);
  const subtype = readClassification(specs,key);
  const rules = assetFieldRules(kind, specs);
  const types = kind === 'property' ? PROPERTY_ASSET_SUBTYPES : kind === 'stock' ? STOCK_ASSET_SUBTYPES : GENERAL_ASSET_CATEGORIES;
  function select(key:string,label:string,choices:Choice[]) {
    const value = readClassification(specs, key);
    return <>
      <input type="hidden" name={key} value={value} />
      <AssetChoiceCards label={label} value={value} className={className} placeholder="Choose if known"
        onChange={next => onChange(key, next)}
        options={[...choices.map(([value, label]) => ({ value, label })), ...(value ? [{ value: '', label: 'Clear answer' }] : [])]} />
    </>;
  }
  return <>
    {select(key,'Asset subtype',types.map(item=>[item.value,item.label]))}
    {kind !== 'stock' && select('insuranceUseContext','How is it used?',use)}
    {kind === 'property' && select('propertyInterest','Your interest in the property',interest)}
    {rules.area && <PropertyAreaField label={rules.areaLabel} className={className} land={subtype === 'land'} value={readClassification(specs,'propertySize')} onChange={value=>onChange('propertySize',value)} />}
    {kind === 'manual' && select('insuranceMobility','Where is it used?',mobility)}
    {kind === 'manual' && readClassification(specs,'insuranceUseContext') !== 'home' && select('insuranceCriticalToOperations','Critical to operations?',fact)}
    {kind === 'stock' && select('stockValuationBasis','How is it valued?',basis)}
    {kind === 'stock' && select('stockMovement','Where is it normally kept?',movement)}
    {(subtype === 'commercial_refrigeration' || (kind === 'stock' && subtype !== 'livestock')) && select('insuranceTemperatureSensitiveStock','Temperature-sensitive stock?',fact)}
  </>;
}
