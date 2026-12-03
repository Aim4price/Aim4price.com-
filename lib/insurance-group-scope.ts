import type {Answers} from './register-paperwork';

// Without both policy identifiers the only safe scope is this asset.
export function insuranceGroupScope(assetId: string, answers: Answers) {
  const clean = (value: string | undefined) => (value || '').trim().toLowerCase();
  const insurer = clean(answers.insuranceInsurerName);
  const policy = clean(answers.insurancePolicyNumber);
  return [insurer, policy, clean(answers.group), insurer && policy ? '' : assetId];
}
