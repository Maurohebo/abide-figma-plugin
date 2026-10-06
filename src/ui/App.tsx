import { Header } from './components/Header';
import { Toast } from './components/Toast';
import { ProgressBar } from './components/ui';
import { useT } from './i18n/use-t';
import { AuditScreen } from './screens/Audit';
import { RegistryScreen } from './screens/Registry';
import { RulesScreen } from './screens/Rules';
import { SystemsScreen } from './screens/Systems';
import { useStore } from './state/store';

export function App() {
  const t = useT();
  const ready = useStore((s) => s.ready);
  const tab = useStore((s) => s.tab);

  if (!ready) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8">
        <ProgressBar value={null} />
        <span className="text-fg-secondary">{t('app.loading')}</span>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main className="min-h-0 flex-1">
        {tab === 'audit' && <AuditScreen />}
        {tab === 'rules' && <RulesScreen />}
        {tab === 'systems' && <SystemsScreen />}
        {tab === 'registry' && <RegistryScreen />}
      </main>
      <Toast />
    </div>
  );
}
