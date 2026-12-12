import { Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useStore } from '../store';
import { cx } from '../lib/format';

export function Loading({ text = 'Memuat data…', className }: { text?: string; className?: string }) {
  return (
    <div className={cx('flex items-center justify-center gap-2 py-14 text-[13.5px] text-[hsl(var(--muted-foreground))]', className)}>
      <Loader2 size={16} className="animate-spin" /> {text}
    </div>
  );
}

export function ErrorBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="card-surface flex flex-wrap items-center gap-3 border-[hsl(var(--destructive)/0.3)] p-4 text-[13.5px]">
      <AlertTriangle size={17} className="text-[hsl(var(--destructive))]" />
      <p className="flex-1">{msg}</p>
      {onRetry && (
        <button onClick={onRetry} className="press min-h-[38px] rounded-[9px] border border-[hsl(var(--border))] px-3 font-semibold hover:bg-black/[0.04]">
          Coba lagi
        </button>
      )}
    </div>
  );
}

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} className={cx('anim-in pointer-events-auto flex max-w-[480px] items-start gap-2.5 rounded-[12px] px-4 py-3 text-[13.5px] font-medium shadow-[0_10px_30px_-10px_rgb(0_0_0/0.35)]',
          t.kind === 'ok' ? 'bg-[hsl(150_4%_12%)] text-white' : 'bg-[hsl(var(--destructive))] text-white')}>
          {t.kind === 'ok' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
          {t.msg}
        </div>
      ))}
    </div>
  );
}
