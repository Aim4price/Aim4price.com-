import styles from './AssetFlowProgress.module.css';

type Props = {
  label: string;
  steps: readonly { id: string; label: string }[];
  current: number;
  reviewed: readonly string[];
};

export default function AssetFlowProgress({ label, steps, current, reviewed }: Props) {
  const step = steps[current];
  if (!step) return null;

  return (
    <div className={styles.progress} role="progressbar" aria-label={label}
      aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={current + 1}
      aria-valuetext={`${step.label}, section ${current + 1} of ${steps.length}`}>
      {steps.map(({id}, index) => (
        <span key={id} aria-hidden="true" data-current={index === current || undefined}
          data-reviewed={reviewed.includes(id) || undefined} />
      ))}
    </div>
  );
}
