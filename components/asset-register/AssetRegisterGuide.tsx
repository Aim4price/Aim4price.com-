'use client';

import { useId } from 'react';
import type { AssetSheetEntry } from './AssetSheetDialog';
import entryStyles from '../../app/dealer/parts/parts.module.css';
import styles from './AssetRegisterGuide.module.css';

type GuideEntry = Exclude<AssetSheetEntry, 'choose'>;

const entries = [
  { stage: 'one', tone: 'blue', title: 'Add one asset', description: 'Get an estimate or set a value.' },
  { stage: 'edit', tone: 'green', title: 'Add in a sheet', description: 'Type or paste your asset list.' },
  { stage: 'file', tone: 'amber', title: 'Import a file', description: 'Upload an Excel or CSV file.' },
] as const;

export default function AssetRegisterGuide({ onAdd }: { onAdd: (entry: GuideEntry) => void }) {
  const id = useId();
  return (
    <section className={styles.onboarding} aria-labelledby={id}>
      <header>
        <h2 id={id}>Start here</h2>
        <p>How would you like to add your assets?</p>
      </header>
      <div className={`${entryStyles.shareChoices} ${styles.choices}`}>
        {entries.map(entry => (
          <button type="button" key={entry.stage} className={styles.method} data-entry={entry.stage} data-tone={entry.tone} onClick={() => onAdd(entry.stage)}>
            <span>
              <strong>{entry.title}</strong>
              <small>{entry.description}</small>
            </span>
          </button>
        ))}
      </div>
      <div className={styles.notes}>
        <section>
          <h3>Manage an asset</h3>
          <p>Log fuel, costs and maintenance in <strong>Manage</strong>.</p>
          <p>See values and running costs in <strong>Reports</strong>.</p>
        </section>
        <section>
          <h3>Group assets</h3>
          <p>Group a truck and trailer together.</p>
          <p>Each keeps its own records in your register.</p>
        </section>
      </div>
    </section>
  );
}
