import type { InvComponent, Layer } from '../../shared/inventory/schema';
import { profileChanges, RulesEditor } from '../components/RulesEditor';
import { Badge, Button, Notice, ProgressBar, Section, TextField } from '../components/ui';
import { useT } from '../i18n/use-t';
import { activateSystem, exportRegistry, saveRegistry, scanRegistry, setRegistryProfile } from '../state/actions';
import { updateRegistry, useStore } from '../state/store';

const LAYERS: Layer[] = ['primitive', 'semantic', 'unknown'];

function ScanProgress() {
  const t = useT();
  const progress = useStore((s) => s.registry.progress);
  const detail = progress?.detail;
  const label =
    detail === 'variables'
      ? t('registry.progress.variables', { done: progress?.done ?? 0, total: progress?.total ?? 0 })
      : detail === 'styles'
        ? t('registry.progress.styles')
        : detail
          ? t('registry.progress.page', { name: detail, done: progress?.done ?? 0, total: progress?.total ?? 0 })
          : t('app.loading');
  return (
    <div className="flex flex-col gap-1">
      <ProgressBar value={progress ? progress.done / Math.max(progress.total, 1) : null} />
      <span className="text-fg-secondary">{label}</span>
    </div>
  );
}

/** Logo components grouped by family (component set, or the component itself). */
function logoFamilies(components: InvComponent[]): { key: string; name: string; count: number }[] {
  const byKey = new Map(components.map((c) => [c.key, c]));
  const families = new Map<string, { key: string; name: string; count: number }>();
  for (const c of components) {
    if (!c.brand) continue;
    const key = c.setKey ?? c.key;
    const family = families.get(key) ?? { key, name: byKey.get(key)?.name ?? c.name, count: 0 };
    family.count += 1;
    families.set(key, family);
  }
  return [...families.values()];
}

function LogosSection() {
  const t = useT();
  const registry = useStore((s) => s.registry);
  const families = logoFamilies(registry.result!.draft.components);
  return (
    <Section title={t('registry.brand.title')} hint={families.length > 0 ? t('registry.brand.hint') : undefined}>
      {families.length === 0 ? (
        <p className="text-fg-secondary">{t('registry.brand.none')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {families.map((f) => (
            <li key={f.key}>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={!registry.logosExcluded[f.key]}
                  onChange={(e) => updateRegistry((r) => ({ logosExcluded: { ...r.logosExcluded, [f.key]: !e.target.checked } }))}
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{f.name}</span>
                {f.count > 1 && <span className="text-fg-secondary">{t('registry.brand.variants', { count: f.count })}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Default rule settings for files using this system; saved in the inventory. */
function SystemRulesSection() {
  const t = useT();
  const profile = useStore((s) => s.registry.profile);
  const changes = profileChanges(profile);
  return (
    <Section title={t('registry.profile.title')} hint={t('registry.profile.hint')}>
      <details>
        <summary className="cursor-pointer select-none text-fg-brand">
          {changes > 0 ? t('registry.profile.configureChanged', { count: changes }) : t('registry.profile.configure')}
        </summary>
        <div className="mt-2">
          <RulesEditor base={null} value={profile} onChange={setRegistryProfile} />
        </div>
      </details>
    </Section>
  );
}

function Result() {
  const t = useT();
  const registry = useStore((s) => s.registry);
  const env = useStore((s) => s.env);
  const active = useStore((s) => s.active);
  const result = registry.result!;
  const { stats, draft } = result;

  return (
    <>
      <Section title={t('registry.stats.title')}>
        <div className="flex flex-col gap-2">
          {result.previousRevision !== undefined && (
            <Notice>{t('registry.newRevision', { previous: result.previousRevision, revision: draft.revision })}</Notice>
          )}
          {result.warnings.map((w) => (
            <Notice key={w.key} tone="warning">
              {t(w.key, w.params)}
            </Notice>
          ))}
          <TextField label={t('registry.name')} value={registry.name} onChange={(name) => updateRegistry({ name })} />
          <TextField
            label={t('registry.versionLabel')}
            value={registry.versionLabel}
            onChange={(versionLabel) => updateRegistry({ versionLabel })}
          />
          <ul className="flex flex-col gap-0.5">
            <li>
              {t('counts.collections', { count: stats.collections })} · {t('counts.variables', { count: stats.variables.total })}
              {stats.variables.hidden > 0 && <span className="text-fg-secondary"> ({t('registry.stats.hidden', { count: stats.variables.hidden })})</span>}
            </li>
            <li>
              {t('counts.styles', { count: stats.styles.total })}
              {stats.styles.unpublished > 0 && <span className="text-fg-secondary"> ({t('registry.stats.unpublished', { count: stats.styles.unpublished })})</span>}
            </li>
            <li>
              {t('registry.stats.components', stats.components)}
              {stats.components.unpublished > 0 && (
                <span className="text-fg-secondary"> ({t('registry.stats.unpublished', { count: stats.components.unpublished })})</span>
              )}
            </li>
          </ul>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={registry.includeUnpublished}
              onChange={(e) => updateRegistry({ includeUnpublished: e.target.checked })}
            />
            {t('registry.includeUnpublished')}
          </label>
        </div>
      </Section>

      {draft.collections.length > 0 && (
        <Section title={t('registry.layers.title')} hint={t('registry.layers.hint')}>
          <ul className="flex flex-col gap-1.5">
            {draft.collections.map((c) => (
              <li key={c.key} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {c.name}
                </span>
                <span className="text-fg-secondary">{c.modes.length > 1 ? c.modes.map((m) => m.name).join(' / ') : null}</span>
                <select
                  className="h-6 rounded border border-line bg-surface px-1"
                  value={registry.layers[c.key] ?? c.layer}
                  onChange={(e) => updateRegistry((r) => ({ layers: { ...r.layers, [c.key]: e.target.value as Layer } }))}
                >
                  {LAYERS.map((l) => (
                    <option key={l} value={l}>
                      {t(`layer.${l}`)}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <LogosSection />

      <SystemRulesSection />

      <div className="flex flex-wrap gap-2 px-4 py-3">
        <Button variant="primary" disabled={registry.status === 'saving'} onClick={() => void saveRegistry()}>
          {t('registry.save')}
        </Button>
        <Button onClick={exportRegistry}>{t('registry.export')}</Button>
        {registry.savedId && active?.summary.id !== registry.savedId && !env?.readOnly && (
          <Button variant="ghost" onClick={() => void activateSystem(registry.savedId)}>
            {t('registry.useHere')}
          </Button>
        )}
        {registry.savedId && <Badge tone="success">{t('registry.saved')}</Badge>}
      </div>
    </>
  );
}

export function RegistryScreen() {
  const t = useT();
  const registry = useStore((s) => s.registry);
  const env = useStore((s) => s.env);
  const hasLocal = env ? env.local.variables + env.local.styles > 0 : true;

  return (
    <div className="h-full overflow-auto">
      <Section title={t('registry.title')} hint={t('registry.intro')}>
        <div className="flex flex-col gap-2">
          {!hasLocal && <Notice>{t('registry.noLocal')}</Notice>}
          {registry.status === 'scanning' ? (
            <ScanProgress />
          ) : (
            <Button variant={registry.result ? 'secondary' : 'primary'} className="self-start" onClick={() => void scanRegistry()}>
              {registry.result ? t('registry.rescan') : t('registry.scan')}
            </Button>
          )}
        </div>
      </Section>
      {registry.result && registry.status !== 'scanning' && <Result />}
    </div>
  );
}
