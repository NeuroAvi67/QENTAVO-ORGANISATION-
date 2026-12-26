import React from 'react';
import { AlertTriangle, CheckCircle2, Circle, Clock, Info, PauseCircle, X } from 'lucide-react';
import type { ToastMessage } from '../context/WorkspaceContext';

export function MemberMonogram({
  name,
  isActive = true,
  size = 'md',
}: {
  name: string;
  isActive?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sizeClass =
    size === 'lg'
      ? 'w-12 h-12 text-sm'
      : size === 'sm'
      ? 'w-8 h-8 text-xs'
      : 'w-10 h-10 text-xs';

  return (
    <div
      className={`${sizeClass} rounded-lg border flex items-center justify-center font-mono-tabular font-semibold shrink-0 transition-colors ${
        !isActive
          ? 'bg-[#070B14] border-slate-800 text-slate-500'
          : 'bg-gradient-to-br from-[#16223B] to-[#0B1221] border-slate-700/70 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
      }`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export function StatusIndicator({
  tone,
  label,
}: {
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  label: string;
}) {
  const colorClass =
    tone === 'success'
      ? 'text-emerald-400'
      : tone === 'warning'
      ? 'text-amber-400'
      : tone === 'danger'
      ? 'text-red-400'
      : tone === 'info'
      ? 'text-blue-400'
      : 'text-slate-400';

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
      ? Clock
      : tone === 'danger'
      ? AlertTriangle
      : tone === 'info'
      ? PauseCircle
      : Circle;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="q-surface rounded-xl p-8 sm:p-10 text-center space-y-3">
      <div className="w-10 h-0.5 bg-gradient-to-r from-transparent via-blue-500/50 to-transparent mx-auto mb-1" />
      <h3 className="font-display text-base font-semibold text-white">{title}</h3>
      <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onAction}
            className="q-btn-primary px-4 py-2 text-sm font-medium rounded-lg min-h-[40px]"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading workspace records">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="q-skeleton h-14 rounded-xl"
        />
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 q-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md q-modal-panel rounded-xl p-6 space-y-4">
        <h2 id="confirm-dialog-title" className="font-display text-lg font-semibold text-white">
          {title}
        </h2>
        <p className="text-sm text-slate-300 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="q-btn-secondary px-4 py-2 text-sm font-medium rounded-lg min-h-[40px]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium rounded-lg min-h-[40px] disabled:opacity-50 ${
              destructive
                ? 'bg-red-600 text-white border border-red-500/60 hover:bg-red-500 transition-colors'
                : 'q-btn-primary'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto q-toast-enter q-modal-panel flex items-start justify-between gap-3 p-3.5 rounded-xl text-sm text-slate-100"
        >
          <div className="flex items-start gap-2.5">
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
            ) : toast.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
            className="text-slate-400 hover:text-white p-0.5 shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
