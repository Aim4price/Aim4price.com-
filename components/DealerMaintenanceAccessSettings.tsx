'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  DealerMaintenanceAccessSummary,
  DealerMaintenancePermissions,
} from '../lib/dealer-maintenance-tracker';
import styles from './DealerMaintenanceAccessSettings.module.css';
import AssetAccessSettingsDialog from './asset-register/AssetAccessSettingsDialog';
import registerStyles from '../app/asset-register/page.module.css';

type Props = {
  assetId: string;
  assetTitle?: string;
  entries: DealerMaintenanceAccessSummary[];
  mutationUrl: string;
  onEntriesChange: (entries: DealerMaintenanceAccessSummary[]) => void;
  canEdit?: boolean;
  emptyText?: string;
};

type AccessResponse = {
  ok?: boolean;
  trackingAccess?: DealerMaintenanceAccessSummary;
  error?: string;
};

export const DEFAULT_DEALER_MAINTENANCE_PERMISSIONS: DealerMaintenancePermissions = {
  canViewHistory: false,
  canViewParts: false,
  canAddParts: false,
  canViewLoggedProblems: false,
  canViewMaintenanceReports: false,
  canViewCostOfOwnership: false,
  canCreateMaintenanceSchedules: true,
  canUpdateSerial: true,
  canUpdateReplacementPrice: true,
};

export const dealerMaintenancePermissionOptions: Array<{
  key: keyof DealerMaintenancePermissions;
  title: string;
  description: string;
}> = [
  {key:'canUpdateDetails', title:'Update details', description:'Edit details and view asset documents.'},
  {key:'canUpdateSerial', title:'Update serial / VIN', description:'Edit the asset identifier.'},
  {key:'canAccessLocation', title:'Update location', description:'Change the asset location.'},
  {key:'canAddDocuments', title:'Add documents', description:'Upload files to this asset in your vault.'},
  {key:'canAddPhotos', title:'Add photos', description:'Upload asset photos.'},
  {key:'canAddCosts', title:'Add costs', description:'Record costs and documents.'},
  {key:'canViewLoggedProblems', title:'Log problems', description:'Record and resolve problems.'},
  {key:'canViewParts', title:'View parts', description:'View saved part numbers.'},
  {key:'canAddParts', title:'Manage parts', description:'Add, edit or delete parts.'},
  {key:'canAddMaintenance', title:'Add maintenance', description:'Record completed work.'},
  {key:'canCreateMaintenanceSchedules', title:'Schedule maintenance', description:'Plan upcoming work.'},
  {key:'canViewHistory', title:'View history', description:'Read permitted asset activity.'},
  {key:'canSuggestCurrentValue', title:'Update current value', description:'Update or suggest a value.'},
  {key:'canUpdateReplacementPrice', title:'Update replacement price', description:'Update or suggest a price.'},
  {key:'canViewMaintenanceReports', title:'View maintenance reports', description:'View and download reports.'},
  {key:'canViewCostOfOwnership', title:'View ownership costs', description:'View and download cost reports.'},

];

export const dealerMaintenancePermissionGroups: Array<{ title: string; keys: Array<keyof DealerMaintenancePermissions>; note?: string }> = [
  { title: 'Asset details', keys: ['canUpdateDetails', 'canUpdateSerial', 'canAccessLocation', 'canAddPhotos', 'canAddDocuments'] },
  { title: 'Costs and values', keys: ['canAddCosts', 'canSuggestCurrentValue', 'canUpdateReplacementPrice'], note: 'Manual values can be updated. Aim4price values require owner approval. Upload invoices through Add costs.' },
  { title: 'Maintenance and parts', keys: ['canAddMaintenance', 'canCreateMaintenanceSchedules', 'canViewLoggedProblems', 'canViewParts', 'canAddParts'] },
  { title: 'History and reports', keys: ['canViewHistory', 'canViewMaintenanceReports', 'canViewCostOfOwnership'] },
];

function copyPermissions(value: DealerMaintenancePermissions): DealerMaintenancePermissions {
  return { ...value };
}

type PermissionPickerProps = {
  reportDownloads?: { enabled: boolean; onChange: (enabled: boolean) => void };
  marketPrice?: { enabled: boolean; onChange: (enabled: boolean) => void };
  lockedPermissions?: Array<keyof DealerMaintenancePermissions>;
  value: DealerMaintenancePermissions;
  onChange: (permissions: DealerMaintenancePermissions, marketPriceEnabled?: boolean) => void;
  disabled?: boolean;
};

export type SharePermissionChoice = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

export type SharePermissionGroup = {
  title: string;
  choices: SharePermissionChoice[];
  note?: string;
  // Group-wide figures are disclosed separately from the recipient's permissions.
  disclosure?: SharePermissionChoice;
};

export function SharePermissionGrid({ groups, onSelectAll, disabled = false }: {
  groups: SharePermissionGroup[];
  onSelectAll: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const editable = groups.flatMap(group => group.choices).filter(choice => !choice.disabled);
  const allSelected = editable.length > 0 && editable.every(choice => choice.checked);
  return <div className={styles.permissionGroups} data-permission-groups>
    {groups.map((group, index) => (
      <fieldset key={group.title} className={styles.permissionGroup}>
        <legend>{group.title}</legend>
        <div className={styles.permissions} data-permission-grid>
          {(group.disclosure ? [...group.choices, group.disclosure] : group.choices).map(choice => (
            <label key={choice.label} className={`${styles.permission} ${choice.checked ? styles.permissionEnabled : ''}`}>
              <input type="checkbox" checked={choice.checked} disabled={disabled || choice.disabled}
                onChange={event => choice.onChange(event.target.checked)} />
              <span><strong>{choice.label}</strong></span>
            </label>
          ))}
        </div>
        {index === groups.length - 1 && <div className={styles.permissionToolbar} data-permission-toolbar>
          <label className={styles.selectAll}>
            <input type="checkbox" disabled={disabled || !editable.length} checked={allSelected}
              ref={input => { if (input) input.indeterminate = !allSelected && editable.some(choice => choice.checked); }}
              onChange={event => onSelectAll(event.target.checked)} />
            <span>Select all permissions</span>
          </label>
        </div>}
        {group.note && <p className={styles.permissionNote} data-permission-note>{group.note}</p>}
      </fieldset>
    ))}
  </div>;
}

export function DealerMaintenancePermissionPicker({
  value, onChange, disabled = false, lockedPermissions = [], marketPrice, reportDownloads,
}: PermissionPickerProps) {
  const detailKeys = (['canUpdateYear','canUpdateUsage','canUpdateCondition'] as const)
    .filter(key => !lockedPermissions.includes(key));
  const detailPermissions = (checked: boolean) => Object.fromEntries(detailKeys.map(key => [key, checked]));
  const groups = dealerMaintenancePermissionGroups.map(group => {
    const choices: SharePermissionChoice[] = group.keys.map(key => ({
      label: dealerMaintenancePermissionOptions.find(option => option.key === key)!.title,
      checked: value[key] === true,
      disabled: lockedPermissions.includes(key),
      onChange: checked => onChange({ ...value, [key]: checked, ...(key === 'canUpdateDetails' ? detailPermissions(checked) : {}) }),
    }));
    if (group.title === 'Costs and values' && marketPrice) {
      choices.push({label: 'Update market price', checked: marketPrice.enabled, onChange: marketPrice.onChange});
    }
    if (group.title === 'History and reports' && reportDownloads) {
      choices.push({label: 'Download reports', checked: reportDownloads.enabled, onChange: reportDownloads.onChange});
    }
    return {title: group.title, note: group.note, choices};
  });
  function selectAll(checked: boolean) {
    const editable = dealerMaintenancePermissionOptions.filter(option => !lockedPermissions.includes(option.key));
    onChange({
      ...value,
      ...(!lockedPermissions.includes('canUpdateDetails') ? detailPermissions(checked) : {}),
      ...Object.fromEntries(editable.map(option => [option.key, checked])),
    }, marketPrice ? checked : undefined);
    reportDownloads?.onChange(checked);
  }
  return <SharePermissionGrid groups={groups} onSelectAll={selectAll} disabled={disabled} />;
}

export default function DealerMaintenanceAccessSettings({
  assetId,
  assetTitle = 'Shared asset',
  entries,
  mutationUrl,
  onEntriesChange,
  canEdit = true,
  emptyText = 'No dealer or supplier is currently tracking this asset.',
}: Props) {
  const [drafts, setDrafts] = useState<Record<string, DealerMaintenancePermissions>>({});
  const [busyId, setBusyId] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'revoke'>('save');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState('');
  const [failedLogos, setFailedLogos] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(entries.map((entry) => [entry.id, copyPermissions(entry.permissions)])));
    setSelectedEntryId((current) => entries.some((entry) => entry.id === current) ? current : '');
  }, [entries]);

  const changedIds = useMemo(
    () => new Set(entries.flatMap((entry) => {
      const draft = drafts[entry.id];
      if (!draft) return [];
      return dealerMaintenancePermissionOptions.some(({ key }) => draft[key] !== entry.permissions[key]) ? [entry.id] : [];
    })),
    [drafts, entries],
  );

  async function save(entry: DealerMaintenanceAccessSummary) {
    const permissions = drafts[entry.id];
    if (!permissions || busyId) return;
    setBusyId(entry.id);
    setBusyAction('save');
    setNotice(null);
    try {
      const response = await fetch(mutationUrl, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, accessId: entry.id, permissions }),
      });
      const payload = await response.json().catch(() => null) as AccessResponse | null;
      if (!response.ok || !payload?.ok || !payload.trackingAccess) {
        throw new Error(payload?.error || 'Failed to save dealer or supplier tracking permissions.');
      }
      onEntriesChange(entries.map((item) => item.id === entry.id ? payload.trackingAccess as DealerMaintenanceAccessSummary : item));
      setSelectedEntryId('');
      setNotice({ tone: 'success', text: `${entry.dealerName} permissions saved.` });
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : 'Failed to save dealer or supplier tracking permissions.' });
    } finally {
      setBusyId('');
    }
  }

  async function revoke(entry: DealerMaintenanceAccessSummary) {
    if (busyId) return;
    setBusyId(entry.id);
    setBusyAction('revoke');
    setNotice(null);
    try {
      const response = await fetch(mutationUrl, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, accessId: entry.id, dealerUserId: entry.dealerUserId, partnerUserId: entry.dealerUserId }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || 'Failed to stop dealer or supplier tracking.');
      }
      onEntriesChange(entries.filter((item) => item.id !== entry.id));
      setSelectedEntryId('');
      setNotice({ tone: 'success', text: `${entry.dealerName} can no longer track this asset.` });
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : 'Failed to stop dealer or supplier tracking.' });
    } finally {
      setBusyId('');
    }
  }

  if (!entries.length) {
    return <p className={styles.empty}>{emptyText}</p>;
  }

  const selectedEntry = entries.find((entry) => entry.id === selectedEntryId) ?? null;

  return (
    <div className={styles.manager}>
      {notice && !selectedEntry ? (
        <p className={`${styles.notice} ${notice.tone === 'success' ? styles.noticeSuccess : styles.noticeError}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      ) : null}

      {selectedEntry ? (
        <AssetAccessSettingsDialog
          title="Business asset settings"
          assetTitle={assetTitle}
          onClose={() => {
            if (busyId) return;
            setDrafts(current => ({ ...current, [selectedEntry.id]: copyPermissions(selectedEntry.permissions) }));
            setSelectedEntryId('');
            setNotice(null);
          }}
          footer={
            <div data-access-actions className={`${registerStyles.formActions} ${registerStyles.exportActions} ${registerStyles.quoteTrackingSettingsActions}`}>
              <button type="button" className={registerStyles.secondaryButton} disabled={Boolean(busyId)} onClick={() => {
                setDrafts(current => ({ ...current, [selectedEntry.id]: copyPermissions(selectedEntry.permissions) }));
                setSelectedEntryId('');
                setNotice(null);
              }}>Cancel</button>
              {canEdit ? <>
                <button type="button" className={registerStyles.secondaryButton} onClick={() => void revoke(selectedEntry)} disabled={Boolean(busyId)}>{busyId && busyAction === 'revoke' ? 'Disabling…' : 'Disable tracking'}</button>
                <button type="button" className={registerStyles.primaryButton} onClick={() => void save(selectedEntry)} disabled={Boolean(busyId) || !changedIds.has(selectedEntry.id)}>
                  {busyId === selectedEntry.id && busyAction === 'save' ? 'Saving…' : 'Save asset settings'}
                </button>
              </> : null}
            </div>
          }
        >
          {notice?.tone === 'error' ? <p className={`${styles.notice} ${styles.noticeError}`} role="alert">{notice.text}</p> : null}
          <DealerMaintenancePermissionPicker
            value={drafts[selectedEntry.id] ?? selectedEntry.permissions}
            onChange={(permissions) => {
              setDrafts(current => ({ ...current, [selectedEntry.id]: permissions }));
              setNotice(null);
            }}
            disabled={!canEdit || Boolean(busyId)}
          />
        </AssetAccessSettingsDialog>
      ) : null}

        <div className={styles.list} aria-label="Businesses with access">
          {entries.map((entry) => {
            const enabledCount = dealerMaintenancePermissionOptions.filter((option) => (
              (drafts[entry.id] ?? entry.permissions)[option.key]
            )).length;
            return (
              <button
                key={entry.id}
                type="button"
                className={styles.dealerChoice}
                onClick={() => {
                  setSelectedEntryId(entry.id);
                  setNotice(null);
                }}
              >
                <span className={styles.dealerChoiceInitial} aria-hidden="true">
                  {entry.dealerLogoUrl && failedLogos[entry.id] !== entry.dealerLogoUrl ? (
                    <img src={entry.dealerLogoUrl} alt="" className={styles.dealerLogo} onError={() => setFailedLogos(current => ({ ...current, [entry.id]: entry.dealerLogoUrl! }))} />
                  ) : entry.dealerName.trim().charAt(0).toUpperCase() || 'D'}
                </span>
                <span className={styles.dealerChoiceCopy}>
                  <strong>{entry.dealerName}</strong>
                  <small>{enabledCount} of {dealerMaintenancePermissionOptions.length} permissions enabled</small>
                </span>
                <span className={styles.activeStatus}><i aria-hidden="true" />Active</span>
              </button>
            );
          })}
        </div>
    </div>
  );
}
