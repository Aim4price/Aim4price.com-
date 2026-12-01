import { savedDetail } from '../lib/asset-display-details';
import AssetPickerDetail from './AssetPickerDetail';

/** Shared identity line for saved-asset selection rows. */
export default function AssetSerialNumber({ value }: { value?: string | null }) {
  const serial = savedDetail(value);
  return serial ? <AssetPickerDetail serial>Serial / VIN: {serial}</AssetPickerDetail> : null;
}
