'use client';
import {specialistActions, type Audience} from '../../lib/register-paperwork';
import {SharePermissionGrid, type SharePermissionGroup} from '../DealerMaintenanceAccessSettings';

type SpecialistAudience = Exclude<Audience, 'Dealer' | 'Owner'>;

const specialistSections: Record<SpecialistAudience, {
  details: string; secondary?: string; secondaryActions: string[]; disclosure?: string;
}> = {
  Financier: {details: 'Finance agreement', secondary: 'Balances and settlements',
    secondaryActions: ['balance', 'settle'], disclosure: 'Include shared facility balances'},
  Accountant: {details: 'Acquisition and disposal', secondary: 'Value in your accounts', secondaryActions: ['books']},
  Insurer: {details: 'Insurance details', secondary: 'Group insurance', secondaryActions: [], disclosure: 'Include group insurance limits'},
  'Licence renewal partner': {details: 'Licence details', secondaryActions: []},
};

export default function SpecialistPermissionPicker({ audience, actions, onActionsChange, downloadReports, onDownloadReportsChange,
  includeGroupFigures, onGroupFiguresChange, includeFinanceFigures, onFinanceFiguresChange, includePhotos, onPhotosChange }: {
  audience: SpecialistAudience;
  actions: string[];
  onActionsChange: (actions: string[]) => void;
  downloadReports: boolean;
  onDownloadReportsChange: (enabled: boolean) => void;
  includeFinanceFigures?:boolean;
  onFinanceFiguresChange?:(enabled:boolean)=>void;
  includePhotos?: boolean;
  onPhotosChange?: (enabled:boolean) => void;
  includeGroupFigures?: boolean;
  onGroupFiguresChange?: (enabled: boolean) => void;
}) {
  const labels = specialistActions[audience]!;
  const section = specialistSections[audience];
  const actionKeys = Object.keys(labels);
  const detailKeys = actionKeys.filter(key => key !== 'upload' && key !== 'history' && key !== 'addPhotos' && !section.secondaryActions.includes(key));
  function actionChoice(key: string) {
    return {
      label: labels[key], checked: actions.includes(key),
      onChange: (checked: boolean) => onActionsChange(checked ? [...actions, key] : actions.filter(action => action !== key)),
    };
  }
  const history = actionChoice('history');
  const download = {label: 'Download reports', checked: downloadReports, onChange: onDownloadReportsChange};
  if (audience==='Financier') {
    const balance=actionChoice('balance');
    const groups:SharePermissionGroup[]=[
      {title:'Agreement and identity',choices:['confirmStatus','agreement','assetIdentity','serialNumber'].map(actionChoice)},
      {title:'Balances and settlement',choices:[
        {label:'View balances and agreement amounts',checked:!!includeFinanceFigures,onChange:checked=>{
          onFinanceFiguresChange?.(checked);
          if (!checked) onActionsChange(actions.filter(key=>key!=='balance'));
        }},
        {...balance,onChange:checked=>{if (checked) onFinanceFiguresChange?.(true);balance.onChange(checked);}},
        actionChoice('settle')],
        disclosure:{label:'Include shared facility balances',checked:!!includeGroupFigures,onChange:checked=>onGroupFiguresChange?.(checked)}},
      {title:'Documents and photos',choices:[actionChoice('viewDocuments'),actionChoice('upload'),
        {label:'Show asset photos',checked:!!includePhotos,onChange:checked=>onPhotosChange?.(checked)},actionChoice('addPhotos')]},
      {title:'History and reports',choices:[history,download]},
    ];
    return <><p>Finance partners can see the asset values and available replacement prices. Choose what else to share below.</p>
      <SharePermissionGrid groups={groups} onSelectAll={checked=>{
      onActionsChange(checked ? actionKeys : []);onFinanceFiguresChange?.(checked);
      onDownloadReportsChange(checked);onPhotosChange?.(checked);
    }}/></>;
  }
  const groups: SharePermissionGroup[] = [
    {title: section.details, choices: detailKeys.map(actionChoice)},
    ...(section.secondary ? [{title: section.secondary, choices: section.secondaryActions.map(actionChoice),
      disclosure: section.disclosure && onGroupFiguresChange ? {label: section.disclosure, checked: !!includeGroupFigures, onChange: onGroupFiguresChange} : undefined}] : []),
    {title: audience==='Licence renewal partner' ? 'Documents and photos' : 'Documents', choices: [
      actionChoice('upload'),
      ...(audience==='Licence renewal partner' ? [
        ...(onPhotosChange ? [{label:'Show asset photos',checked:!!includePhotos,onChange:onPhotosChange}] : []),
        actionChoice('addPhotos'),
      ] : []),
    ]},
    ...(audience === 'Licence renewal partner'
      ? [{title: 'History', choices: [history]}, {title: 'Reports', choices: [download]}]
      : [{title: 'History and reports', choices: [history, download]}]),
  ];
  return <SharePermissionGrid groups={groups} onSelectAll={checked => {
    onActionsChange(checked ? actionKeys : []);
    onDownloadReportsChange(checked);
    onPhotosChange?.(checked);
  }} />;
}
