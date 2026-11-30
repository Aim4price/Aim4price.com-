export function readContextAnswers(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, answer]) =>
    /^[a-z][a-zA-Z0-9]{0,50}$/.test(key) && typeof answer === 'string' && answer.length <= 250));
}

export type ContextField = {key: string; label: string; options?: string[]};
const field = (key: string, label: string, options?: string[]): ContextField => ({key, label, options});
const use = field('use', 'How is it used?', ['Personal', 'Business', 'Both']);
const mobility = field('leavesPremises', 'Does it leave the premises?', ['Yes', 'No', 'Sometimes']);
const ownership = field('ownership', 'Who owns it?', ['Owned', 'Leased', 'Third party']);
const quantity = field('quantity', 'Quantity');
const unit = field('unit', 'Unit');
const rate = field('unitValue', 'Value per unit (R)');
const valueDate = field('valueDate', 'Valuation date');
const source = field('source', 'Valuation source or reference');

export function contextFields(kind: string, subtype: string): {questions: ContextField[]; details: ContextField[]} {
  if (kind === 'stock') {
    const specific: Record<string,ContextField[]> = {
      raw_materials: [field('material','Material')],
      finished_goods: [field('batch','Batch')],
      resale_goods: [field('sku','Product code')],
      work_in_progress: [field('job','Job or batch'),field('stage','Completion stage')],
      parts_spares: [field('partNumber','Part number')],
      agricultural_inputs: [field('batch','Batch'),field('expiry','Expiry or season')],
      produce: [field('grade','Grade'),field('lot','Lot or harvest')],
      livestock: [field('species','Species or class'),field('tag','Animal tag or herd reference')],
      third_party_stock: [field('owner','Stock owner')],
    };
    return {questions: [field('seasonal','Does the quantity vary seasonally?', ['Yes','No','Not sure'])],
      details: [...(specific[subtype] ?? []), quantity, unit, rate, valueDate]};
  }
  if (kind === 'property') return {questions: [], details: [
    ...(subtype === 'solar_installation' ? [field('solarCapacityKwp','Capacity (kWp)')] : []),
    ...(subtype === 'land' ? [field('siteIssues','Site issues (e.g. erosion or drainage)')] : []), field('propertyReference','Property or parent reference'), field('marketValue','Recorded market value (R)'),
    valueDate, source, field('valuationScope','What does this valuation include?')]};
  if (kind === 'manual') {
    const specific: Record<string,ContextField[]> = {
      furniture_contents:[quantity], appliances:[field('purchaseDate','Purchase date')],
      computers_it:[field('specification','Specification')], portable_electronics:[field('assignedTo','Assigned to')],
      commercial_refrigeration:[field('capacity','Capacity')], kitchen_catering:[field('capacity','Capacity')],
      security_systems:[field('coverage','System coverage')], power_energy:[ownership,field('capacity','Capacity')],
      fixtures_improvements:[quantity,field('parent','Parent property')], high_value_items:[field('maker','Maker or artist'), source,valueDate],
    };
    return {questions:[],details:specific[subtype] ?? [quantity]};
  }
  const businessUse = field('machineryUse','How is it used?', ['Own work','Contract work','Both']);
  const questions = kind === 'equipment' || kind === 'tractor' ? [businessUse] : kind === 'tools' ? [use,mobility] : [use];
  return {questions, details:kind === 'boat' ? [field('valuationScope','Does the value include the motor or trailer?')] : []};
}
