'use client';

import { useEffect, useState } from 'react';
import { createPortal } from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import AssetOptionIcon from './AssetOptionIcon';
import { AssetChoiceDialog } from './AssetChoiceCards';
import controls from '../../app/asset-register/page.module.css';
import styles from './AssetChoiceCards.module.css';

const endpoint = '/api/asset-register/custom-types';

export default function CustomAssetTypeDialog({ value, onBack, onSelect }: {
  value: string; onBack: () => void; onSelect: (name: string) => void;
}) {
  const [names, setNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        setNames(data.names);
      } catch {
        if (!controller.signal.aborted) setError('Could not load saved types.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function save() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      if (!response.ok) throw new Error();
      const data = await response.json();
      onSelect(data.name);
    } catch {
      setError('Could not save this type. Try again.');
      setSaving(false);
    }
  }

  async function deleteType(target: string) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: target }),
      });
      if (!response.ok) throw new Error();
      setNames(current => current.filter(item => item !== target));
      setDeleteTarget(null);
    } catch {
      setError('Could not delete this type. Try again.');
    } finally {
      setSaving(false);
    }
  }

  if (deleteTarget !== null) {
    const cancel = () => { setDeleteTarget(null); setError(''); };
    return createPortal(<LeadActionDialog title="Delete saved type?" assetTitle="" busy={saving} onClose={cancel}
      footer={<>
        <button type="button" className={styles.back} disabled={saving} onClick={cancel}>Cancel</button>
        <button type="button" className={styles.deleteConfirm} disabled={saving} onClick={() => void deleteType(deleteTarget)}>
          {saving ? 'Deleting…' : 'Delete type'}
        </button>
      </>}>
      <p>Remove <strong>{deleteTarget}</strong> from your saved types? Existing assets keep their type.</p>
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>, document.body);
  }

  if (manual) {
    const back = () => { setManual(false); setError(''); };
    return createPortal(<LeadActionDialog title="Enter asset type" assetTitle="" busy={saving} onClose={back}
      footer={<><button type="button" className={styles.back} onClick={back} disabled={saving}>Back</button>
        <button type="submit" form="custom-type-form" className={controls.primaryButton} disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save type'}</button></>}>
      <form id="custom-type-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label className={styles.typeName}>Type name<input autoFocus maxLength={40} value={name} onChange={event => setName(event.target.value)} required /></label>
        {error && <p role="alert">{error}</p>}
      </form>
    </LeadActionDialog>, document.body);
  }

  return <AssetChoiceDialog title="Other asset types" subtitle={error || (loading ? 'Loading saved types…' : '')}
    renderOptionAction={option => option.value.startsWith('type:') && (
      <button type="button" className={styles.trash} disabled={loading} aria-label={`Delete ${option.label}`}
        title={`Delete ${option.label}`} onClick={() => { setError(''); setDeleteTarget(option.label); }}>
        <AssetOptionIcon value="trash" />
      </button>
    )}
    busy={loading} value={value ? 'type:' + value : ''} options={[
      ...names.map(label => ({ value: 'type:' + label, label, description: 'Saved type' })),
      { value: 'manual', label: 'Enter manually', description: 'New asset type' },
      ...(error ? [{ value: 'retry', label: 'Try again', description: 'Load saved types' }] : []),
    ]} onClose={onBack} onBack={onBack} onSelect={choice => {
      if (choice === 'retry') setAttempt(current => current + 1);
      else if (choice === 'manual') { setManual(true); setError(''); }
      else onSelect(choice.slice(5));
    }} />;
}
