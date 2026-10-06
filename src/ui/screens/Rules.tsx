import { profileChanges, RulesEditor } from '../components/RulesEditor';
import { Button, Notice, Section } from '../components/ui';
import { useT } from '../i18n/use-t';
import { setDocumentProfile } from '../state/actions';
import { useStore } from '../state/store';

/** Rule settings of the audited file, over the active system's profile. */
export function RulesScreen() {
  const t = useT();
  const profiles = useStore((s) => s.profiles);
  const active = useStore((s) => s.active);
  const readOnly = useStore((s) => Boolean(s.env?.readOnly));
  const changes = profileChanges(profiles?.document);

  return (
    <div className="h-full overflow-auto">
      <Section
        title={t('rules.title')}
        hint={active && profiles?.system ? t('rules.intro.system', { name: active.summary.name }) : t('rules.intro')}
        action={
          changes > 0 &&
          !readOnly && (
            <Button size="sm" variant="danger" onClick={() => void setDocumentProfile(null)}>
              {t('rules.resetAll')}
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-3">
          {readOnly && <Notice>{t('rules.readOnly')}</Notice>}
          {profiles ? (
            <RulesEditor
              base={profiles.system}
              value={profiles.document}
              readOnly={readOnly}
              onChange={(profile) => void setDocumentProfile(profile)}
            />
          ) : (
            <p className="text-fg-secondary">{t('app.loading')}</p>
          )}
        </div>
      </Section>
    </div>
  );
}
