const MODIFIER_GLYPHS = new Set(['⌘', '⇧', '⌥', '⌃']);

/**
 * Splits a macOS shortcut label into discrete keycap glyphs.
 * Examples:
 * - "⌘N" -> ["⌘", "N"]
 * - "⌘," -> ["⌘", ","]
 * - "⌘↵" -> ["⌘", "↵"]
 * - "Esc" -> ["Esc"]
 * - "/" -> ["/"]
 */
export function splitShortcutKeys(shortcut: string): readonly string[] {
  if (/^[↑↓←→]+$/.test(shortcut)) {
    return Array.from(shortcut);
  }
  const keys: string[] = [];
  let i = 0;
  while (i < shortcut.length) {
    const ch = shortcut[i];
    if (ch && MODIFIER_GLYPHS.has(ch)) {
      keys.push(ch);
      i += 1;
    } else {
      break;
    }
  }
  const rest = shortcut.slice(i).trim();
  if (rest.length > 0) {
    keys.push(rest);
  }
  return keys.length > 0 ? keys : [shortcut];
}

export type KbdVariant = 'surface' | 'compact' | 'tooltip' | 'ghost';

const VARIANT_CLASSES: Record<KbdVariant, string> = {
  surface:
    'inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[5px] border border-line bg-surface px-1 font-sans type-caption font-medium leading-none text-ink-muted shadow-[0_1px_0_var(--border-default)]',
  compact:
    'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-line bg-surface px-1 font-sans type-caption font-medium leading-none text-ink-muted',
  tooltip:
    'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans type-caption font-medium leading-none opacity-90',
  ghost:
    'inline-flex items-center font-sans type-caption font-medium leading-none opacity-80',
};

export interface KbdShortcutProps {
  readonly shortcut: string;
  readonly variant?: KbdVariant;
  readonly className?: string;
}

export function KbdShortcut(props: KbdShortcutProps) {
  const variant = props.variant ?? 'surface';
  const keys = splitShortcutKeys(props.shortcut);
  const gapClass = variant === 'ghost' ? 'gap-[2px]' : 'gap-[3px]';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center ${gapClass} ${props.className ?? ''}`}
    >
      {keys.map((key, idx) => (
        <kbd
          key={`${key}:${idx}`}
          style={
            variant === 'tooltip'
              ? { backgroundColor: 'var(--tooltip-kbd-bg)' }
              : undefined
          }
          className={VARIANT_CLASSES[variant]}
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
