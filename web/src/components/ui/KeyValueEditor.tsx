import { Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SecretEntry, SecretEntryInput } from '../../types/protocol';
import { Button } from './Button';

interface EditableRow {
  readonly id: number;
  readonly key: string;
  readonly value: string;
  readonly isSecret: boolean;
  readonly masked: boolean;
}

export interface KeyValueEditorProps {
  readonly entries: readonly SecretEntry[];
  readonly keyPlaceholder: string;
  readonly valuePlaceholder: string;
  readonly addLabel: string;
  readonly emptyText: string;
  readonly onCommit: (next: readonly SecretEntryInput[]) => void;
}

export function KeyValueEditor(props: KeyValueEditorProps) {
  const [rows, setRows] = useState<readonly EditableRow[]>(() =>
    props.entries.map((entry, idx) => ({
      id: idx + 1,
      key: entry.key,
      value: entry.masked ? '' : entry.value,
      isSecret: entry.is_secret,
      masked: entry.masked,
    })),
  );
  const [nextId, setNextId] = useState(props.entries.length + 1);

  useEffect(() => {
    setRows(
      props.entries.map((entry, idx) => ({
        id: idx + 1,
        key: entry.key,
        value: entry.masked ? '' : entry.value,
        isSecret: entry.is_secret,
        masked: entry.masked,
      })),
    );
    setNextId(props.entries.length + 1);
  }, [props.entries]);

  const commitRows = (candidate: readonly EditableRow[]) => {
    const cleaned: SecretEntryInput[] = [];
    for (const row of candidate) {
      const k = row.key.trim();
      if (k.length === 0) continue;
      if (row.masked) {
        cleaned.push({ key: k, value: '••••••••', masked: true });
      } else {
        cleaned.push({ key: k, value: row.value, masked: false });
      }
    }
    props.onCommit(cleaned);
  };

  const updateRow = (id: number, patch: Partial<EditableRow>, immediateCommit = false) => {
    const next = rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    setRows(next);
    if (immediateCommit) {
      commitRows(next);
    }
  };

  const removeRow = (id: number) => {
    const next = rows.filter((row) => row.id !== id);
    setRows(next);
    commitRows(next);
  };

  const addRow = () => {
    const id = nextId;
    setNextId(id + 1);
    setRows((prev) => [...prev, { id, key: '', value: '', isSecret: false, masked: false }]);
  };

  return (
    <div className="space-y-2">
      {rows.length === 0 ? (
        <p className="type-meta text-ink-muted">{props.emptyText}</p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              <input
                type="text"
                value={row.key}
                onChange={(ev) => updateRow(row.id, { key: ev.target.value })}
                onBlur={() => commitRows(rows)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault();
                    commitRows(rows);
                  }
                }}
                placeholder={props.keyPlaceholder}
                aria-label={props.keyPlaceholder}
                style={{ boxShadow: 'var(--input-shadow)' }}
                className="h-8 w-[40%] rounded-[7px] border border-line bg-[var(--input-bg)] px-2.5 font-mono type-meta text-ink transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-accent/70 focus:ring-[3px] focus:ring-accent/15 focus:outline-none"
              />
              {row.masked ? (
                <div className="flex h-8 flex-1 items-center justify-between rounded-[7px] border border-line bg-[var(--input-bg)] px-2.5 type-meta text-ink-muted">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Lock size={12} aria-hidden="true" />
                    <span>Stored secret</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => updateRow(row.id, { masked: false, value: '' })}
                    className="type-meta font-medium text-accent hover:underline"
                  >
                    Replace
                  </button>
                </div>
              ) : (
                <input
                  type={row.isSecret ? 'password' : 'text'}
                  value={row.value}
                  onChange={(ev) => updateRow(row.id, { value: ev.target.value, masked: false })}
                  onBlur={() => commitRows(rows)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter') {
                      ev.preventDefault();
                      commitRows(rows);
                    }
                  }}
                  placeholder={props.valuePlaceholder}
                  aria-label={`${row.key || props.keyPlaceholder} value`}
                  style={{ boxShadow: 'var(--input-shadow)' }}
                  className="h-8 flex-1 rounded-[7px] border border-line bg-[var(--input-bg)] px-2.5 font-mono type-meta text-ink transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-accent/70 focus:ring-[3px] focus:ring-accent/15 focus:outline-none"
                />
              )}
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                aria-label={`Remove ${row.key || 'entry'}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-hover hover:text-err"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <Button variant="ghost" size="xs" onClick={addRow}>
        <Plus size={13} aria-hidden="true" />
        <span>{props.addLabel}</span>
      </Button>
    </div>
  );
}
