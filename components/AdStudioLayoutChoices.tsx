'use client';

import { useRef, useState, type ReactNode } from 'react';
import { AD_DESIGN_FIELDS, AD_DESIGN_SIZES, type AdCustomDesign } from '../lib/ad-custom-design';
import { EXAMPLE_TEMPLATE_CODE, parseAdTemplateCode } from '../lib/ad-custom-code';
import type { MarketplaceAdContent } from '../lib/marketplace-ad-renderer';
import AdDesignEditor from './AdDesignEditor';
import StudioIcon, { type StudioIconName } from './StudioIcon';
import styles from './AdStudioClient.module.css';

function LayoutChoice({ title, description, icon, onClick, expanded }: {
  title: string; description: string; icon: StudioIconName; onClick: () => void; expanded?: boolean;
}) {
  return (
    <button type="button" className={styles.layoutChoice} data-icon={icon} onClick={onClick}
      aria-expanded={expanded} aria-controls={expanded !== undefined ? 'studio-template-gallery' : undefined}
      aria-haspopup={expanded === undefined ? 'dialog' : undefined}>
      <span className={styles.layoutChoiceIcon}><StudioIcon name={icon} /></span>
      <span className={styles.layoutChoiceCopy}><strong>{title}</strong><small>{description}</small></span>
      <StudioIcon name={expanded ? 'chevron' : 'next'} />
    </button>
  );
}

export default function AdStudioLayoutChoices({ value, content, disabled, onChange, children }: {
  value?: AdCustomDesign | null;
  content: MarketplaceAdContent;
  disabled: boolean;
  onChange: (design: AdCustomDesign) => void;
  children: ReactNode;
}) {
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [built, setBuilt] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const guide = useRef<HTMLDetailsElement>(null);
  const example = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  function openCode() {
    setCode(value ? JSON.stringify(value, null, 2) : '');
    setError('');
    setCopyStatus('');
    if (guide.current) guide.current.open = false;
    dialog.current?.showModal();
    input.current?.focus();
  }

  function buildTemplate() {
    if (disabled) return;
    try {
      const design = parseAdTemplateCode(code);
      onChange(design);
      setGalleryOpen(false);
      setBuilt(true);
      dialog.current?.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the template code and try again.');
      input.current?.focus();
    }
  }

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(EXAMPLE_TEMPLATE_CODE);
      setCopyStatus('Example code copied.');
    } catch {
      if (guide.current) guide.current.open = true;
      example.current?.select();
      setCopyStatus('Example code selected. Use your device’s Copy command.');
    }
  }

  return (
    <>
      <fieldset className={styles.stepFieldset} disabled={disabled}>
        <legend className={styles.srOnly}>Layout options</legend>
        <div className={styles.layoutChoices}>
          <LayoutChoice title="Use a template" description="Choose a ready-made advert layout." icon="layout"
            expanded={galleryOpen} onClick={() => { setBuilt(false); setGalleryOpen(!galleryOpen); }} />
          <LayoutChoice title="Build your own" icon="palette"
            description={value ? 'Edit the layers in your current design.' : 'Arrange photos, text and shapes on a blank canvas.'}
            onClick={() => { setBuilt(false); setEditorOpen(true); }} />
          <LayoutChoice title="Paste template code" description="Build an editable layout from JSON." icon="code" onClick={openCode} />
        </div>
        <div id="studio-template-gallery" hidden={!galleryOpen}>{galleryOpen && children}</div>
      </fieldset>
      {built && <p className={styles.customDesignStatus} role="status"><StudioIcon name="check" />Template built. Choose Build your own to edit, or Review to save.</p>}
      {editorOpen && !disabled && <AdDesignEditor value={value} content={content} onChange={onChange} onClose={() => setEditorOpen(false)} />}

      <dialog ref={dialog} className={styles.codeDialog} aria-labelledby="studio-code-title">
        <div className={styles.dialogHeading}>
          <h2 id="studio-code-title">Paste template code</h2>
          <button type="button" data-modal-close="true" aria-label="Close template code" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <p>Build the layout to preview it with your business details.</p>
        <label htmlFor="studio-template-code">Template JSON</label>
        <textarea id="studio-template-code" ref={input} spellCheck={false} autoCapitalize="off" autoCorrect="off"
          value={code} placeholder="Paste your template JSON here" aria-invalid={Boolean(error)}
          aria-describedby={error ? 'studio-code-error' : undefined}
          onChange={event => { setCode(event.target.value); setError(''); }} />
        {error && <p id="studio-code-error" role="alert" className={styles.codeError}>{error}</p>}
        <details ref={guide} className={styles.codeGuide}>
          <summary>Format guide</summary>
          <p>Use version 1. Sizes in pixels are {Object.entries(AD_DESIGN_SIZES).map(([name, size]) => name + ' ' + size.join(' × ')).join(', ')}.</p>
          <p>List up to 40 layers from back to front. Each layer has a kind (text, photo, logo, rectangle or circle) and a frame (x, y, width, height).</p>
          <p>Use “text” for fixed wording. Use “field” for {Object.keys(AD_DESIGN_FIELDS).join(', ')}. Asset photo slots use photoIndex 0 to 3.</p>
          <textarea ref={example} aria-label="Example template JSON" value={EXAMPLE_TEMPLATE_CODE} readOnly spellCheck={false} />
        </details>
        <div className={styles.codeActions}>
          <button className={styles.secondaryButton} type="button" onClick={() => void copyExample()}><StudioIcon name="copy" />Copy example code</button>
          <button className={styles.primaryButton} type="button" disabled={disabled} onClick={buildTemplate}><StudioIcon name="layout" />Build template</button>
        </div>
        {copyStatus && <p role="status">{copyStatus}</p>}
      </dialog>
    </>
  );
}
