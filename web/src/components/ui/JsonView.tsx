import { Check, Copy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { copyToClipboard, prettyJson, tokenizeJson, type JsonTokenKind } from '../../lib/format';

const TOKEN_COLOR: Record<JsonTokenKind, string> = {
  key: 'text-[var(--json-key)]',
  string: 'text-[var(--json-string)]',
  number: 'text-[var(--json-number)]',
  bool: 'text-[var(--json-bool)]',
  null: 'text-[var(--json-null)]',
  punct: 'text-[var(--json-punct)]',
  plain: 'text-ink-secondary',
};

export interface JsonViewProps {
  readonly raw: string;
  readonly label?: string;
  readonly maxHeightClass?: string;
  readonly onCopied?: (text: string) => void;
  readonly formatAsJson?: boolean;
}

export function JsonView(props: JsonViewProps) {
  const [copied, setCopied] = useState(false);
  const formatted = useMemo(
    () => (props.formatAsJson === false ? props.raw : prettyJson(props.raw)),
    [props.raw, props.formatAsJson],
  );
  const tokens = useMemo(
    () => (props.formatAsJson === false ? null : tokenizeJson(formatted)),
    [formatted, props.formatAsJson],
  );

  const handleCopy = async () => {
    const ok = await copyToClipboard(formatted);
    if (ok) {
      setCopied(true);
      props.onCopied?.(formatted);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="overflow-hidden rounded-[8px] border border-line bg-[var(--bg-code)]">
      {props.label !== undefined && (
        <div className="flex items-center justify-between border-b border-line-subtle px-3 py-1.5">
          <span className="text-[12px] font-medium text-ink-secondary">{props.label}</span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[12px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
            aria-label={`Copy ${props.label}`}
          >
            {copied ? (
              <>
                <Check size={12} className="text-ok" aria-hidden="true" />
                <span className="text-ok">Copied</span>
              </>
            ) : (
              <>
                <Copy size={12} aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      )}
      <pre
        className={`m-0 overflow-auto p-3 font-mono text-[12px] leading-[1.55] select-text whitespace-pre-wrap break-words ${props.maxHeightClass ?? 'max-h-[300px]'}`}
      >
        {tokens !== null
          ? tokens.map((tok, i) => (
              <span key={i} className={TOKEN_COLOR[tok.kind]}>
                {tok.text}
              </span>
            ))
          : formatted}
      </pre>
    </div>
  );
}
