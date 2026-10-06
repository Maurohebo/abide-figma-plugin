import { useStore } from '../state/store';
import { cx } from './ui';

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div
      role="status"
      className={cx(
        'pointer-events-none fixed inset-x-3 bottom-3 rounded-md px-3 py-2 shadow-lg',
        toast.tone === 'danger' ? 'bg-danger text-fg-onbrand' : 'bg-line-strong text-surface',
      )}
    >
      {toast.text}
    </div>
  );
}
