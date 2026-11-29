import { contextFields, type ContextField } from '../../lib/asset-context';
export { readContextAnswers } from '../../lib/asset-context';

export default function AssetContextFields({kind, subtype, answers, onChange, className}: {
  kind: string; subtype: string; answers: Record<string,string>; onChange: (next:Record<string,string>)=>void; className: string;
}) {
  const {questions, details} = contextFields(kind, subtype);
  function control({key,label,options}: ContextField) {
    const value = answers[key] || '';
    const change = (answer:string) => onChange({...answers,[key]:answer});
    return <label className={className} key={key}><span>{label}</span>
      {options ? <select value={value} onChange={event=>change(event.target.value)}>
        <option value="">Choose if known</option>{options.map(option=><option key={option}>{option}</option>)}
      </select> : <input value={value} maxLength={250} onChange={event=>change(event.target.value)} />}
    </label>;
  }
  return <>{questions.map(control)}{details.length > 0 && <details><summary>Additional details</summary>{details.map(control)}</details>}</>;
}
