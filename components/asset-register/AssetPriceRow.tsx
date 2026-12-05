import type {ComponentPropsWithoutRef} from 'react';
import AssetDetailIcon from './AssetDetailIcon';
import styles from './AssetCardDetails.module.css';

type Props = ComponentPropsWithoutRef<'button'> & {
  label: string;
  icon: 'replacement' | 'market' | 'insurance' | 'alert';
};

export default function AssetPriceRow({label, icon, children, onClick, ...buttonProps}: Props) {
  const cells = <>
    <span className={styles.priceLabel}><AssetDetailIcon kind={icon}/><strong>{label}</strong></span>
    <span className={styles.priceValue}>{children}</span>
  </>;
  return onClick
    ? <button type="button" className={styles.priceRow} onClick={onClick} {...buttonProps}>{cells}</button>
    : <div className={styles.priceRow}>{cells}</div>;
}
