import { useEffect, useRef, useState, type ReactNode } from 'react';

/** 数値の入力欄。打っている間は自由に書け、Enter か欄の外で確定する */
export function NumberField(props: {
  value: number; onCommit: (v: number) => void; step?: number; min?: number; max?: number;
  width?: string; label: string; digits?: number; disabled?: boolean;
}) {
  const fmt = (v: number) => (props.digits === undefined ? String(v) : v.toFixed(props.digits));
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft);
    setDraft(null);
    if (!Number.isFinite(v)) return;
    const c = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, v));
    if (c !== props.value) props.onCommit(c);
  };
  return (
    <input type="number" inputMode="decimal" aria-label={props.label} title={props.label} disabled={props.disabled}
      step={props.step} min={props.min} max={props.max} style={{ width: props.width ?? '6em' }}
      value={draft ?? fmt(props.value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); }
        if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); }
      }} />
  );
}

/** ブラウザ標準の confirm ではなく自前の確認画面（U-03） */
export function ConfirmDialog(props: { open: boolean; title: string; body?: ReactNode; okLabel: string; onOk: () => void; onCancel: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (props.open) okRef.current?.focus(); }, [props.open]);
  if (!props.open) return null;
  return (
    <div className="modal-back" onPointerDown={props.onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={props.title} onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') props.onCancel(); }}>
        <h2>{props.title}</h2>
        {props.body && <div className="modal-body">{props.body}</div>}
        <div className="modal-actions">
          <button onClick={props.onCancel}>やめる</button>
          <button ref={okRef} className="danger" onClick={props.onOk}>{props.okLabel}</button>
        </div>
      </div>
    </div>
  );
}

export type Toast = { id: number; text: string; kind?: 'info' | 'warn' };
export function Toasts({ items }: { items: Toast[] }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => <div key={t.id} className={'toast ' + (t.kind ?? 'info')}>{t.text}</div>)}
    </div>
  );
}

export function useToasts() {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = (text: string, kind: Toast['kind'] = 'info', ms = 4000) => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-3), { id, text, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), ms);
  };
  return { items, push };
}
