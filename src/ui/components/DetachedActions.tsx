import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { Finding } from '../../shared/findings';
import { useT } from '../i18n/use-t';
import { cancelInstanceRequest, replaceDetached, requestInstance } from '../state/actions';
import { Button } from './ui';

const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

/**
 * Replace a detached layer by its component, keep it and request the missing
 * instance (with a note), or ignore it when the detachment is intended.
 */
export function DetachedActions({ finding, busy, onIgnore }: { finding: Finding; busy: boolean; onIgnore?: () => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(finding.request?.note ?? '');

  if (editing) {
    return (
      <span className="flex w-full flex-col gap-1.5" onClick={stop} onKeyDown={stop}>
        <textarea
          autoFocus
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('detached.notePlaceholder')}
          className="w-full resize-y rounded-md border border-line bg-surface px-2 py-1.5 text-fg outline-none focus:border-line-selected"
        />
        <span className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              void requestInstance(finding, note);
            }}
          >
            {t('detached.saveRequest')}
          </Button>
        </span>
      </span>
    );
  }

  return (
    <span className="flex w-full flex-col gap-1.5">
      {finding.request && (
        <span className="rounded-md bg-surface-secondary px-2 py-1 text-fg-secondary [overflow-wrap:anywhere]">
          {finding.request.note || t('detached.noNote')}
        </span>
      )}
      <span className="flex flex-wrap justify-end gap-1">
        {onIgnore && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={(e) => (stop(e), onIgnore())}>
            {t('ignore.action')}
          </Button>
        )}
        {finding.request ? (
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={(e) => (stop(e), void cancelInstanceRequest(finding))}>
              {t('detached.removeRequest')}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={(e) => (stop(e), setEditing(true))}>
              {t('detached.editRequest')}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" disabled={busy} onClick={(e) => (stop(e), setEditing(true))}>
            {t('detached.request')}
          </Button>
        )}
        <Button size="sm" variant="primary" disabled={busy} onClick={(e) => (stop(e), void replaceDetached(finding))}>
          {t('detached.replace')}
        </Button>
      </span>
    </span>
  );
}
