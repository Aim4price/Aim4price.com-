import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import layout from '../asset-register/AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

const icons: Record<string, string> = {
  'Serial / VIN': 'serial', Make: 'replacement', Model: 'market', Year: 'year',
  Status: 'license', Registration: 'registration', Expiry: 'year', Register: 'sharedBy',
  'Licence type': 'license', 'Deregistration submitted': 'year',
  'Confirmed deregistration date': 'year', 'Deregistration reference': 'registration',
};

export default function LicenceAssetFacts({facts}: {facts: [string, string | number][]}) {
  return <div className={styles.assetPrimaryDetails}>
    {facts.map(([label, value]) => <div className={styles.assetDetailRow} key={label}>
      <span className={layout.detailLabel}><AssetDetailIcon kind={icons[label] || 'info'}/>{label}</span>
      <strong>{value}</strong>
    </div>)}
  </div>;
}
