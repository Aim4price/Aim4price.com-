import SharedAssetCountIcon from './SharedAssetCountIcon';
import assetStyles from '../../app/asset-register/page.module.css';
import sharedStyles from '../../app/leads/shared-assets.module.css';
import ReceivedShareMenu, {type RemovalProps} from './ReceivedShareMenu';
import SharedInboxRow from './SharedInboxRow';

export default function SharedUmbrellaSummary({title,titles,sender,date,expanded=false,toggle,panelId,href,removal,viewed}:{viewed:boolean;removal?:RemovalProps;title:string;titles:string[];sender:string;date:string;expanded?:boolean;toggle?:()=>void;panelId?:string;href?:string}) {
  if (href) return <SharedInboxRow viewed={viewed} title={title} sender={sender} date={date} assetCount={titles.length} href={href} removal={removal} />;
  return (<section className={sharedStyles.card} data-expanded={expanded}
    onClick={event => {
      if ((event.target as Element).closest('button,a') || window.getSelection()?.toString()) return;
      toggle?.();
    }}>
    <SharedAssetCountIcon count={titles.length}/>
    <div className={sharedStyles.body}>
      <div className={sharedStyles.heading}>
        <h2>{title}</h2>
        <span className={sharedStyles.count}>{titles.length} {titles.length === 1 ? 'asset' : 'assets'}</span>
      </div>
      <div className={sharedStyles.metadata}>
        <strong>{sender}</strong>
        <span>Received {date}</span>
      </div>
      {!expanded && (
        <div className={sharedStyles.preview}>
          {titles.slice(0, 2).map((name,index) => (
            <span key={index} className={assetStyles.assetGroupPreview} title={name}>{name}</span>
          ))}
          {titles.length > 2 && <span className={assetStyles.assetGroupPreview}>+{titles.length - 2} more</span>}
        </div>
      )}
    </div>
    <div className={sharedStyles.actions}>
    <button type="button" className={sharedStyles.toggle} onClick={toggle} aria-expanded={expanded} aria-controls={panelId}>
      <svg className={assetStyles.buttonIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d={expanded ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}/></svg>
      {expanded ? 'Hide details' : 'View assets'}
    </button>
    {removal && <ReceivedShareMenu {...removal} title={title} sender={sender} count={titles.length} kind="group"/>}
    </div>
  </section>);
}
