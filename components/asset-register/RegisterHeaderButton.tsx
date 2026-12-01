import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import styles from '../../app/asset-register/page.module.css';
import { DownloadIcon } from './AssetActionIcon';

type IconProps = { className?: string };

function SummaryIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M7 8h3M7 12h2M7 16h2" />
      <path d="M16 3a2.12 2.12 0 0 1 3 3l-7 7-4 1 1-4Z" />
      <path d="m14 5 3 3" />
    </svg>
  );
}

function FilterIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 5h16M7 12h10M10 19h4" />
      <circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="19" r="1.5" />
    </svg>
  );
}

const actions = {
  summary: {
    label: 'Summary', icon: SummaryIcon,
    className: `${styles.summaryTriggerButton} ${styles.headerOptionsButton}`,
    tooltip: 'Get a quick overview of the assets in this register.',
  },
  filters: {
    label: 'Filters', icon: FilterIcon, className: styles.filterTriggerButton,
    tooltip: 'Filter assets to narrow your search.',
  },
  download: {
    label: 'Download', icon: DownloadIcon, className: styles.headerDownloadButton,
    tooltip: 'Download all or selected assets as Excel or PDF.',
  },
};

type Props = Omit<ComponentPropsWithoutRef<'button'>, 'children' | 'className'> & {
  action: keyof typeof actions;
  filterCount?: number;
  tooltip?: string;
};

const RegisterHeaderButton = forwardRef<HTMLButtonElement, Props>(function RegisterHeaderButton(
  { action, filterCount = 0, tooltip, ...props }, ref,
) {
  const { label, icon: Icon, className, tooltip: defaultTooltip } = actions[action];
  const classes = [styles.secondaryButton, className];
  if (action === 'filters' && filterCount > 0) classes.push(styles.filterTriggerButtonActive);
  if (action === 'filters' && props['aria-expanded'] === true) classes.push(styles.filterTriggerButtonOpen);

  return (
    <button ref={ref} type="button" className={classes.join(' ')}
      data-tooltip={tooltip ?? defaultTooltip} data-tooltip-style="description" {...props}>
      <Icon className={styles.buttonIcon} />
      <span>{label}</span>
      {action === 'filters' && filterCount > 0 && <span className={styles.filterActiveBadge}>{filterCount}</span>}
    </button>
  );
});

export default RegisterHeaderButton;
