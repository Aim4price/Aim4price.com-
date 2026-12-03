'use client';
import {specialistActions, type Audience} from '../../lib/register-paperwork';
import {SharePermissionGrid, type SharePermissionGroup} from '../DealerMaintenanceAccessSettings';

type SpecialistAudience = Exclude<Audience, 'Dealer' | 'Owner'>;

const specialistSections: Record<SpecialistAudience, {
  details: string; secondary?: string; secondaryActions: string[]; disclosure?: string;
}> = {
  Financier: {details: 'Finance agreement', secondary: 'Balances and settlements',
    secondaryActions: ['balance', 'settle'], disclosure: 'Include shared facility balances'},
  Accountant: {details: 'Acquisition and disposal', secondary: 'Book figures', secondaryActions: ['books']},
  Insurer: {details: 'Insurance details', secondary: 'Group insurance', secondaryActions: [], disclosure: 'Include group insurance limits'},
  'Licence renewal partner': {details: 'Licence details', secondaryActions: []},
};

export default function SpecialistPermissionPicker({ audience, actions, onActionsChange, downloadReports, onDownloadReportsChange,
  includeGroupFigures, onGroupFiguresChange }: {
  audience: SpecialistAudience;
  actions: string[];
  onActionsChange: (actions: string[]) => void;
  downloadReports: boolean;
  onDownloadReportsChange: (enabled: boolean) => void;
  includeGroupFigures?: boolean;
  onGroupFiguresChange?: (enabled: boolean) => void;
}) {
  const labels = specialistActions[audience]!;
  const section = specialistSections[audience];
  const actionKeys = Object.keys(labels);
  const detailKeys = actionKeys.filter(key => key !== 'upload' && key !== 'history' && !section.secondaryActions.includes(key));
  function actionChoice(key: string) {
    return {
      label: labels[key], checked: actions.includes(key),
      onChange: (checked: boolean) => onActionsChange(checked ? [...actions, key] : actions.filter(action => action !== key)),
    };
  }
  const groups: SharePermissionGroup[] = [
    {title: section.details, choices: detailKeys.map(actionChoice)},
    ...(section.secondary ? [{title: section.secondary, choices: section.secondaryActions.map(actionChoice),
      disclosure: section.disclosure && onGroupFiguresChange ? {label: section.disclosure, checked: !!includeGroupFigures, onChange: onGroupFiguresChange} : undefined}] : []),
    {title: 'Documents', choices: [actionChoice('upload')]},
    {title: 'History and reports', choices: [actionChoice('history'),
      {label: 'Download reports', checked: downloadReports, onChange: onDownloadReportsChange}]},
  ];
  return <SharePermissionGrid groups={groups} onSelectAll={checked => {
    onActionsChange(checked ? actionKeys : []);
    onDownloadReportsChange(checked);
  }} />;
}
