import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetActionIcon from '../asset-register/AssetActionIcon';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import layout from '../asset-register/AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

const icons: Record<string, string> = {
  'Serial / VIN': 'serial', Make: 'replacement', Model: 'market', Year: 'year',
  Status: 'license', Registration: 'registration', Expiry: 'year', Register: 'sharedBy',
  'Licence type': 'license', 'Deregistration submitted': 'year',
  'Confirmed deregistration date': 'year', 'Deregistration reference': 'registration',
};

export default function LicenceAssetFacts({facts, licence=true, editorFor, onEdit}: {
  facts:[string,string|number][]; licence?:boolean; editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  onEdit?:(editor:FactEditor, trigger:HTMLButtonElement)=>void;
}) {
  return <div className={styles.assetPrimaryDetails}>
    {facts.map(([label,value])=>{
      const editor = editorFor?.(label,value);
      const editable = editor && onEdit;
      const content = <>
        {licence ? <span className={layout.detailLabel}><AssetDetailIcon kind={icons[label] || 'info'}/>{label}</span> : <span>{label}</span>}
        <strong>{value}{editable && <span className={layout.factEdit} aria-hidden="true"><AssetActionIcon action="details"/> Edit</span>}</strong>
      </>;
      return editable ? <button key={label} type="button" aria-label={`Edit ${label}: ${value}`}
        className={`${styles.assetDetailRow} ${styles.assetDetailRowButton} ${layout.editableFact}`}
        onClick={e=>onEdit(editor,e.currentTarget)}>{content}</button>
        : <div key={label} className={styles.assetDetailRow}>{content}</div>;
    })}
  </div>;
}
