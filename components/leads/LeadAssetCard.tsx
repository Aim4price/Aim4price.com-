import type { ReactNode } from "react";
import assetStyles from "../../app/asset-register/page.module.css";
import styles from "../../app/leads/page.module.css";

/** Shared by signed-in Leads and public enquiries. Controls and permitted data are supplied by each caller. */
export default function LeadAssetCard({
  expanded = true,
  registerLayout = false,
  identity,
  aside,
  children,
  className = "",
}: {
  expanded?: boolean;
  registerLayout?: boolean;
  identity: ReactNode;
  aside: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-shared-register-card={registerLayout || undefined}
      className={`${assetStyles.assetCard} ${registerLayout ? '' : styles.leadAssetCard} ${className} ${expanded ? assetStyles.assetCardExpanded : ""}`}
    >
      <div
        className={registerLayout ? assetStyles.assetHeader : `${assetStyles.assetHeader} ${styles.leadAssetHeader} ${styles.expandedLeadHeader}`}
      >
        <div
          className={registerLayout ? assetStyles.assetTitleBlock : `${assetStyles.assetTitleBlock} ${styles.expandedLeadIdentity}`}
        >
          {identity}
        </div>
        <div
          className={registerLayout ? assetStyles.assetHeaderAside : `${assetStyles.assetHeaderAside} ${styles.leadAssetHeaderAside} ${styles.expandedLeadAside}`}
        >
          {aside}
        </div>
      </div>
      {children}
    </div>
  );
}
