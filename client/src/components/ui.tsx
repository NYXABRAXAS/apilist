import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { STATUS_COLOR, statusClass } from '../lib/format';

// ---------- toasts ----------
type Toast = { id: number; type: 'success' | 'error' | 'info'; text: string };
const ToastCtx = createContext<(type: Toast['type'], text: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((type: Toast['type'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, type, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), type === 'error' ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.type}`} role="status">
            {t.type === 'success' ? <CheckCircle2 size={18} color="#16a34a" /> : t.type === 'error' ? <AlertCircle size={18} color="#dc2626" /> : <Info size={18} color="#2563eb" />}
            <div style={{ flex: 1 }}>{t.text}</div>
            <button className="icon-btn" onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))} aria-label="Close"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------- small pieces ----------
export const Status = ({ value }: { value?: string | null }) => <span className={statusClass(value)}>{value || '—'}</span>;

export const Spinner = () => <span className="spinner" />;
export const Loading = ({ text = 'Loading…' }: { text?: string }) => <div className="loading"><Spinner /> {text}</div>;

export function Modal({ title, onClose, children, footer, size }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'sm' }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size || ''}`} role="dialog" aria-modal="true">
        <div className="modal-h"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ title, message, confirmText = 'Confirm', danger, onConfirm, onClose, busy }: { title: string; message: ReactNode; confirmText?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  return (
    <Modal title={title} onClose={onClose} size="sm" footer={<>
      <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy && <Spinner />} {confirmText}</button>
    </>}>
      {message}
    </Modal>
  );
}

export function Progress({ parts, total }: { parts: { value: number; color: string; label?: string }[]; total: number }) {
  return (
    <div className="progress" title={parts.map((p) => `${p.label || ''}: ${p.value}`).join(' · ')}>
      {parts.map((p, i) => p.value > 0 && <span key={i} style={{ width: `${(p.value / (total || 1)) * 100}%`, background: p.color }} />)}
    </div>
  );
}

export const Pct = ({ value }: { value: number }) => (
  <div className="pct">
    <Progress total={100} parts={[{ value, color: value >= 80 ? STATUS_COLOR.Completed : value >= 40 ? STATUS_COLOR['In Progress'] : STATUS_COLOR.Blocked }]} />
    <b>{value}%</b>
  </div>
);

export function StatCard({ label, value, icon, color, onClick, sub }: { label: string; value: number | string; icon: ReactNode; color: string; onClick?: () => void; sub?: string }) {
  return (
    <div className={`card stat ${onClick ? 'clickable' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className={`stat-ic ic-${color}`}>{icon}</div>
      <div>
        <div className="v">{value}</div>
        <div className="l">{label}</div>
        {sub && <div className="small muted">{sub}</div>}
      </div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return <div className="alert alert-error row">{error} <span className="spacer" />{retry && <button className="btn btn-sm" onClick={retry}>Retry</button>}</div>;
}
