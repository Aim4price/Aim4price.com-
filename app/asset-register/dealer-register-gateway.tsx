'use client';
import PageHelp from '../../components/PageHelp';

import AppHeader from '../../components/AppHeader';
import { WorkspaceTile } from '../workspace/workspace-grid';
import styles from '../workspace/workspace.module.css';

type DealerRegisterOption = {
  id: string;
  businessName: string;
  addressLine1: string;
  assetCount: number;
  totalValue: number;
  isPrimary: boolean;
};

function registerHref(register: DealerRegisterOption, view: 'dealer' | 'client', workspacePath: string): string {
  const params = new URLSearchParams({
    dealerView: view,
    registerId: register.id,
  });
  return `${workspacePath}?${params.toString()}`;
}

export default function DealerRegisterGateway({
  registers,
  showAppHeader = true,
  workspacePath = '/asset-register',
  registerManagementHref = '/asset-registers',
}: {
  registers: DealerRegisterOption[];
  showAppHeader?: boolean;
  workspacePath?: string;
  registerManagementHref?: string;
}) {
  const dealerRegister = registers.find((register) => register.isPrimary) ?? registers[0] ?? null;

  return (
    <>
      {showAppHeader ? <AppHeader active="asset-register" brandAlignment="working-column" /> : null}
      <main>
        <section className={styles.shell}>
          <header className={styles.heading}>
            <div className={styles.intro}>
              <h1>Choose an Asset Register</h1>
              <p>Work with your business&apos;s own assets or open an Asset Register managed for a client.</p>
            </div>
            <PageHelp topic="dealerRegisterChoice" />
          </header>
          <nav className={styles.grid} aria-label="Asset Register choices">
            <WorkspaceTile
              label={dealerRegister ? 'Business Asset Register' : 'Create Business Asset Register'}
              href={dealerRegister ? registerHref(dealerRegister, 'dealer', workspacePath) : registerManagementHref}
              topic="register"
            />
            <WorkspaceTile label="Client Asset Registers" href={registerManagementHref} topic="registers" />
          </nav>
        </section>
      </main>
    </>
  );
}
