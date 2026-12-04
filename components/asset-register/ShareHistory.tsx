'use client';
import { useEffect, useState } from 'react';
import ShareHistoryPeople from './ShareHistoryPeople';
import ShareLinkSettings from './ShareLinkSettings';
import type { ExternalSharePermissions } from '../../lib/external-share-permissions';
import styles from './ShareHistory.module.css';
type Entry = {
    token: string;
    permissions: ExternalSharePermissions;
    audience: string | null;
    include_photos: boolean;
    include_finance_figures?:boolean; include_group_figures?:boolean;
    role_actions: string[] | null;
    download_reports: boolean | null;
    created_at: string;
    revoked_at: string | null;
    recipient_name: string | null;
    recipient_email: string | null;
    umbrella_name: string | null;
    protected: boolean;
};
export default function ShareHistory({ assetIds, umbrellaId, subject, onBack }: {
    assetIds: string[];
    subject: string;
    umbrellaId?: string;
    onBack: () => void;
}) {
    const [rows, setRows] = useState<Entry[]>([]), [offset, setOffset] = useState(0), [more, setMore] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [audience,setAudience]=useState<string|null>(null);
    const [editing,setEditing]=useState<Entry|null>(null);
    const [notice,setNotice]=useState('');
    const key = assetIds.join(',');
    useEffect(() => {
        const controller = new AbortController();
        setBusy(true);
        setError('');
        const query = new URLSearchParams({ offset: String(offset) });
        key.split(',').forEach(id => query.append('assetId', id));
        if (umbrellaId)
            query.set('umbrellaId', umbrellaId);
        fetch(`/api/asset-share-links/history?${query}`, { cache: 'no-store', signal: controller.signal }).then(async (r) => { const data = await r.json(); if (!r.ok)
            throw Error(data.error); return data; }).then(data => { if (!data.shares.length && offset > 0) { setOffset(Math.max(0, offset - 5)); return; } setRows(data.shares); setMore(data.hasMore); }).catch(e => { if (!controller.signal.aborted)
            setError(e.message); }).finally(() => { if (!controller.signal.aborted)
            setBusy(false); });
        return () => controller.abort();
    }, [key, umbrellaId, offset, revision]);
    async function revoke(token: string) {
        setBusy(true);
        setError('');
        try {
            const response = await fetch('/api/asset-share-links', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
            if (!response.ok)
                throw Error('Access could not be revoked. Please try again.');
            setRows(current => current.map(row => row.token === token ? { ...row, revoked_at: new Date().toISOString() } : row));
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function remove(token: string) {
        setBusy(true);
        setError('');
        try {
            const response = await fetch('/api/asset-share-links/history', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
            if (!response.ok) throw Error('The link could not be deleted. Please try again.');
            setRows(current => current.filter(row => row.token !== token));
            // Refill this page (or step back if the last page is now empty).
            setRevision(current => current + 1);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }
    return <div className={styles.panel} data-share-history>
  <p className={styles.intro}>Manage your shared links and access.</p>
  {notice && <p role="status">{notice}</p>}
  {error && <p role="alert" className={styles.error}>{error}</p>}
  {!rows.length ? <p className={styles.empty} role="status">{busy ? 'Loading shared links…' : 'No shared links yet.'}</p> : <div className={styles.list} aria-busy={busy}>{rows.map(row => <article className={styles.row} key={row.token}>
   <svg className={styles.linkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2" /></svg><div className={styles.details}><strong>{row.recipient_name || row.recipient_email || row.umbrella_name || 'Shared link'}</strong><small>{new Date(row.created_at).toLocaleString('en-ZA', {dateStyle: 'medium', timeStyle: 'short'})}{row.protected?' · Password protected':''}</small><button className={styles.viewersButton} type="button" aria-expanded={audience===row.token} onClick={()=>setAudience(value=>value===row.token?null:row.token)}>Who opened it</button></div><span className={styles.status} data-revoked={Boolean(row.revoked_at)}>{row.revoked_at ? 'Access revoked' : 'Active'}</span>
   <div className={styles.actions}>{row.revoked_at ? <button className={styles.revoke} type="button" disabled={busy} title="Remove this revoked link from History" onClick={() => void remove(row.token)}>Delete</button> : <><a href={`/asset-share/${row.token}`} target="_blank" rel="noreferrer">Open<span className={styles.srOnly}> shared link in a new tab</span></a><button type="button" disabled={busy} onClick={()=>{setNotice('');setEditing(row);}}>Settings</button><button className={styles.revoke} type="button" disabled={busy} onClick={() => void revoke(row.token)}>Revoke access</button></>}</div>
  {audience===row.token && <ShareHistoryPeople token={row.token} revoked={!!row.revoked_at}/>}
  </article>)}</div>}
  <footer><button type="button" className={styles.backButton} onClick={onBack}>Share options</button><span className={styles.page}>Page {offset / 5 + 1}</span>{offset > 0 && <button type="button" disabled={busy} onClick={() => setOffset(offset - 5)}>Previous</button>}{more && <button type="button" disabled={busy} onClick={() => setOffset(offset + 5)}>Next</button>}</footer>
  {editing && <ShareLinkSettings token={editing.token} subject={subject} initialPermissions={editing.permissions} initialProtected={editing.protected}
    specialist={editing.audience === 'Licence renewal partner' || editing.audience==='Financier' ? {audience:editing.audience,includeFinanceFigures:editing.include_finance_figures!==false,includeGroupFigures:editing.include_group_figures===true,includePhotos:editing.include_photos, roleActions: editing.role_actions ?? [], downloadReports: editing.download_reports === true} : undefined} onClose={()=>setEditing(null)} onSaved={(permissions,protectedLink)=>{setRows(current=>current.map(row=>row.token===editing.token?{...row,permissions,protected:protectedLink}:row));setRevision(current=>current+1);setEditing(null);setNotice('Link settings updated.');}}/>}
 </div>;
}
