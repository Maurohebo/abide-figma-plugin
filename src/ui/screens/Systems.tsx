import { useRef, useState } from 'react';
import type { InventorySummary } from '../../shared/inventory/schema';
import { Badge, Button, cx, FIELD, Notice, ProgressBar, Section } from '../components/ui';
import { useT } from '../i18n/use-t';
import {
  activateSystem,
  copySystem,
  deleteSystem,
  exportSystem,
  importFromLibrary,
  importSystemFile,
  setReferenceMode,
} from '../state/actions';
import { useStore } from '../state/store';

function Counts({ summary }: { summary: InventorySummary }) {
  const t = useT();
  const parts = [t('counts.variables', { count: summary.counts.variables })];
  if (summary.coverage.styles) parts.push(t('counts.styles', { count: summary.counts.styles }));
  if (summary.coverage.components) parts.push(t('counts.components', { count: summary.counts.components }));
  return <span className="text-fg-secondary">{parts.join(' · ')}</span>;
}

function ActiveSystemSection() {
  const t = useT();
  const active = useStore((s) => s.active);
  return (
    <Section
      title={t('systems.active.title')}
      action={
        active && (
          <Button variant="danger" onClick={() => void activateSystem(null)}>
            {t('systems.active.clear')}
          </Button>
        )
      }
    >
      {active ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{active.summary.name}</span>
            <Badge>{t('common.rev', { revision: active.summary.revision })}</Badge>
            <Badge tone="brand">{t(`origin.${active.summary.origin}`)}</Badge>
          </div>
          <Counts summary={active.summary} />
          <span className="self-start">
            <Badge tone={active.libraryStatus === 'not-enabled' ? 'warning' : 'neutral'}>
              {t(`library.status.${active.libraryStatus}`)}
            </Badge>
          </span>
          <span className="text-fg-secondary">{t(`system.storedIn.${active.storedIn}`)}</span>
          {active.newerRevisionInCatalog && (
            <Button variant="primary" className="self-start" onClick={() => void activateSystem(active.summary.id)}>
              {t('systems.active.update', { revision: active.newerRevisionInCatalog })}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-fg-secondary">{t('systems.active.none')}</p>
      )}
    </Section>
  );
}

function ReferenceModesSection() {
  const t = useT();
  const active = useStore((s) => s.active);
  if (!active || active.multiModeCollections.length === 0) return null;
  return (
    <Section title={t('systems.modes.title')} hint={t('systems.modes.hint')}>
      <ul className="flex flex-col gap-1.5">
        {active.multiModeCollections.map((c) => {
          const defaultName = c.modes.find((m) => m.id === c.defaultModeId)?.name ?? '';
          return (
            <li key={c.key} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {c.name}
              </span>
              <select
                className={cx('h-6 max-w-[55%] px-1', FIELD)}
                value={active.referenceModes[c.key] ?? ''}
                onChange={(e) => void setReferenceMode(c.key, e.target.value || null)}
              >
                <option value="">{t('systems.modes.auto', { mode: defaultName })}</option>
                {c.modes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function CatalogSection() {
  const t = useT();
  const catalog = useStore((s) => s.catalog);
  const active = useStore((s) => s.active);
  const fileInput = useRef<HTMLInputElement>(null);
  // window.confirm is not reliable inside plugin iframes: confirm inline instead.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  return (
    <Section
      title={t('systems.catalog.title')}
      hint={t('systems.catalog.hint')}
      action={
        <>
          <Button onClick={() => fileInput.current?.click()}>{t('systems.import.button')}</Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importSystemFile(file);
            }}
          />
        </>
      }
    >
      {catalog.length === 0 && <p className="text-fg-secondary">{t('systems.catalog.empty')}</p>}
      <ul className="flex flex-col gap-2">
        {catalog.map((s) => {
          const inUse = active?.summary.id === s.id;
          return (
            <li key={s.id} className="flex flex-col gap-1 rounded border border-line bg-surface-secondary p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{s.name}</span>
                <Badge>{t('common.rev', { revision: s.revision })}</Badge>
                {s.versionLabel && <Badge>{s.versionLabel}</Badge>}
                <Badge tone="brand">{t(`origin.${s.origin}`)}</Badge>
              </div>
              <Counts summary={s} />
              <div className="flex flex-wrap gap-1 pt-1">
                {inUse ? (
                  <Badge tone="success">{t('systems.catalog.inUse')}</Badge>
                ) : (
                  <Button variant="primary" onClick={() => void activateSystem(s.id)}>
                    {t('systems.catalog.use')}
                  </Button>
                )}
                <Button onClick={() => void exportSystem(s.id)}>{t('systems.catalog.export')}</Button>
                <Button variant="ghost" onClick={() => void copySystem(s.id)}>
                  {t('systems.catalog.copy')}
                </Button>
                <Button variant="danger" onClick={() => setPendingDelete(s.id)}>
                  {t('systems.catalog.delete')}
                </Button>
              </div>
              {pendingDelete === s.id && (
                <Notice tone="danger">
                  <p>{t('systems.catalog.confirmDelete', { name: s.name })}</p>
                  <div className="flex gap-1 pt-1.5">
                    <Button
                      variant="primary"
                      onClick={() => {
                        setPendingDelete(null);
                        void deleteSystem(s.id);
                      }}
                    >
                      {t('systems.catalog.delete')}
                    </Button>
                    <Button onClick={() => setPendingDelete(null)}>{t('common.cancel')}</Button>
                  </div>
                </Notice>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function LibrariesSection() {
  const t = useT();
  const libraries = useStore((s) => s.libraries);
  const catalog = useStore((s) => s.catalog);
  const env = useStore((s) => s.env);
  const importing = useStore((s) => s.libraryImport);

  return (
    <Section title={t('systems.libraries.title')} hint={t('systems.libraries.hint')}>
      {env?.readOnly && <Notice>{t('systems.libraries.devMode')}</Notice>}
      {libraries === null && <ProgressBar value={null} />}
      {libraries?.length === 0 && <p className="text-fg-secondary">{t('systems.libraries.empty')}</p>}
      <ul className="flex flex-col gap-2 pt-1">
        {libraries?.map((lib) => {
          const keys = lib.collections.map((c) => c.key);
          const registered = catalog.some((s) => s.collectionKeys.some((k) => keys.includes(k)));
          const busy = importing?.libraryName === lib.libraryName;
          return (
            <li key={lib.libraryName} className="flex flex-col gap-1 rounded border border-line bg-surface-secondary p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{lib.libraryName}</span>
                <span className="text-fg-secondary">{t('counts.collections', { count: lib.collections.length })}</span>
                {registered && <Badge tone="success">{t('systems.libraries.registered')}</Badge>}
              </div>
              <span className="text-fg-secondary [overflow-wrap:anywhere]">{lib.collections.map((c) => c.name).join(', ')}</span>
              {busy ? (
                <div className="flex flex-col gap-1 pt-1">
                  <ProgressBar value={importing.progress ? importing.progress.done / Math.max(importing.progress.total, 1) : null} />
                  <span className="text-fg-secondary">
                    {t('systems.libraries.importing', { done: importing.progress?.done ?? 0, total: importing.progress?.total ?? '…' })}
                  </span>
                </div>
              ) : (
                <Button
                  className="self-start"
                  disabled={env?.readOnly || importing !== null}
                  onClick={() => void importFromLibrary(lib.libraryName, keys)}
                >
                  {t('systems.libraries.create')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function SystemsScreen() {
  return (
    <div className="h-full overflow-auto">
      <ActiveSystemSection />
      <ReferenceModesSection />
      <CatalogSection />
      <LibrariesSection />
    </div>
  );
}
