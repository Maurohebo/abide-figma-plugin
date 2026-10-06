import { LOCALES } from '../i18n';
import { useT } from '../i18n/use-t';
import { setLocale, setTab } from '../state/actions';
import { useStore, type Tab } from '../state/store';
import { Badge, cx } from './ui';

const TABS: Tab[] = ['audit', 'rules', 'systems', 'registry'];

export function Header() {
  const t = useT();
  const tab = useStore((s) => s.tab);
  const active = useStore((s) => s.active);
  const env = useStore((s) => s.env);
  const locale = useStore((s) => s.locale);

  return (
    <header className="border-b border-line">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <span className="font-semibold">{t('app.title')}</span>
        {env?.readOnly && <Badge tone="warning">{t('env.devMode')}</Badge>}
        <span className="min-w-0 flex-1 text-right text-fg-secondary [overflow-wrap:anywhere]">
          {active ? `${active.summary.name} · ${t('common.rev', { revision: active.summary.revision })}` : t('system.none')}
        </span>
        <div className="flex rounded bg-surface-secondary p-0.5" role="group" aria-label={t('locale.switch')}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => void setLocale(l)}
              className={cx('h-5 rounded px-1.5 text-[10px] uppercase', l === locale ? 'bg-surface font-semibold' : 'text-fg-secondary')}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <nav className="flex gap-1 px-2" role="tablist">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cx(
              'h-8 border-b-2 px-2',
              tab === id ? 'border-line-selected font-semibold' : 'border-transparent text-fg-secondary hover:text-fg',
            )}
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
      </nav>
    </header>
  );
}
