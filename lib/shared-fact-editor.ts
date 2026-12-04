import {actionFields, bookFields, paperworkFields, type Audience} from './register-paperwork';
import {specialistSection} from './register-audience-report';

export const identityLabels = {title:'Asset title', serialNumber:'Serial / VIN', brand:'Brand', model:'Model', yearModel:'Year model'} as const;
export type IdentityField = keyof typeof identityLabels;
export type FactEditor = {action:string; field?:IdentityField; paperworkKey?:string};

const reportKeys: Partial<Record<Audience,Record<string,string>>> = {
  'Licence renewal partner': {Status:'licenseStatus',Registration:'licenseRegistrationNumber',Expiry:'licenseRenewalDate'},
  Insurer: {Status:'insuranceStatus',Insurer:'insuranceInsurerName',Policy:'insurancePolicyNumber',Renewal:'insuranceRenewalDate',
    'Sum insured as recorded':'scheduledAmount','Individual sum insured excl. VAT':'scheduledAmount','Recorded scheduled amount excl. VAT':'scheduledAmount'},
  Financier: {Status:'financeStatus',Agreement:'financeReferenceNumber'},
  Accountant: {'Book figure date':'bookDate','Draft carrying amount':'carrying','Draft accumulated depreciation':'accumulated'},
};

export function sharedFactEditor(audience:Audience, label:string, actions:string[], value:string|number):FactEditor | undefined {
  const section = specialistSection[audience];
  if (!section || (section==='finance' && label==='Status' && value!=='Unknown')) return;
  if (section==='license' || section==='finance') {
    const field = ({'Serial / VIN':'serialNumber',Make:'brand',Model:'model',Year:'yearModel'} as Record<string,IdentityField>)[label];
    const action = field==='yearModel' ? 'yearModel' : 'assetIdentity';
    if (field && actions.includes(action)) return {action,field};
    if (field==='serialNumber' && actions.includes('serialNumber')) return {action:'serialNumber'};
  }
  const fields = [...paperworkFields[section].flat(), ...(section==='accounting' ? bookFields : [])];
  const key = reportKeys[audience]?.[label] ?? (section==='insurance' && label.startsWith('Cover terms · ') ? 'coverTerms' : fields.find(f=>f.label===label)?.key);
  const action = key && actions.find(a=>actionFields(section,a).includes(key));
  if (action) return section==='finance' ? {action,paperworkKey:key} : {action};
}
