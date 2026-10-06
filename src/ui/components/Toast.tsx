import { useStore } from '../state/store';
import { cx } from './ui';

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div
      role="status"
      className={cx(
        'pointer-events-none fixed inset-x-3 bottom-3 z-40 rounded px-3 py-2 shadow-lg',
        toast.tone === 'danger' ? 'bg-danger text-fg-ondanger' : 'bg-brand text-fg-onbrand',
      )}
    >
      {toast.text}
    </div>
  );
}
