import { LOCALES } from '../i18n';
import { useT } from '../i18n/use-t';
import { setLocale, setTab } from '../state/actions';
import { useStore, type Tab } from '../state/store';
import { AppIcon } from './AppIcon';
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
      {/* Row 1 holds only short, fixed-size items so it never squeezes; the system name gets its own row. */}
      <div className="flex items-center gap-2 px-3.5 pt-2.5">
        <AppIcon size={22} />
        <span className="text-[13px] font-semibold">{t('app.title')}</span>
        <span className="flex-1" />
        {env?.readOnly && (
          <span title={t('env.devMode')}>
            <Badge tone="warning">{t('env.devModeShort')}</Badge>
          </span>
        )}
        <div className="flex shrink-0 rounded-[5px] border border-line-strong p-0.5" role="radiogroup" aria-label={t('locale.switch')}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={l === locale}
              onClick={() => void setLocale(l)}
              className={cx(
                'h-5 rounded-[3px] px-1.5 text-[11px] uppercase',
                l === locale ? 'bg-surface-tertiary font-semibold text-fg' : 'text-fg-secondary hover:text-fg',
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="px-3.5 pt-1.5 pl-[44px]">
        <button
          type="button"
          title={t('audit.system.choose')}
          onClick={() => setTab('systems')}
          className="max-w-full rounded border border-line-strong px-1.5 py-px text-left font-mono text-[11px] text-fg-secondary [overflow-wrap:break-word] hover:text-fg"
        >
          {active ? `${active.summary.name} · ${t('common.rev', { revision: active.summary.revision })}` : t('system.none')}
        </button>
      </div>
      {/* Tabs scroll sideways in a narrow window instead of overflowing it. */}
      <nav className="flex gap-0.5 overflow-x-auto px-2 [scrollbar-width:none]" role="tablist">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cx(
              'h-[30px] shrink-0 border-b-2 px-2 whitespace-nowrap',
              tab === id ? 'border-fg font-semibold text-fg' : 'border-transparent text-fg-secondary hover:text-fg',
            )}
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
      </nav>
    </header>
  );
}
