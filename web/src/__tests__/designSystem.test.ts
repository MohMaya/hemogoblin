import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WEB_SRC = resolve(import.meta.dir, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(WEB_SRC, relPath), 'utf8');
}

describe('design system: TextField, Tooltip, unified radii, and Sidebar header rail', () => {
  test('TextField and SearchField provide unified 32px md height, 7px radius, and typography tokens', () => {
    const src = readSrc('components/ui/TextField.tsx');
    expect(src).toContain('export function TextField');
    expect(src).toContain('export function SearchField');
    expect(src).toContain("md: 'h-8 px-2.5 type-label font-normal'");
    expect(src).toContain('rounded-[7px]');
    expect(src).toContain('focus-within:ring-[3px]');
  });

  test('Tooltip uses @base-ui/react/tooltip with crisp instant grouping', () => {
    const src = readSrc('components/ui/Tooltip.tsx');
    expect(src).toContain("from '@base-ui/react/tooltip'");
    expect(src).toContain('export function TooltipProvider');
    expect(src).toContain('export function AppTooltip');
    expect(src).toContain('linetap-tooltip');
  });

  test('Button unifies corner radius to rounded-[7px] across all sizes', () => {
    const src = readSrc('components/ui/Button.tsx');
    expect(src).toContain("xs: 'h-[26px] px-2.5 type-meta font-medium rounded-[7px]");
    expect(src).toContain("sm: 'h-[30px] px-3 type-label rounded-[7px]");
    expect(src).toContain("md: 'h-8 px-3.5 type-label rounded-[7px]");
  });

  test('Sidebar uses dedicated traffic-light spacer, compact identity quick-actions, and AppTooltip without native title=', () => {
    const src = readSrc('components/Sidebar.tsx');
    expect(src).toContain('linetap-sidebar-traffic-spacer');
    expect(src).toContain('aria-label="Open command palette"');
    expect(src).toContain('shortcut="⌘K"');
    expect(src).toContain('aria-label="Add connection"');
    expect(src).toContain('shortcut="⌘N"');
    expect(src).toContain('<AppTooltip');
    expect(src).not.toContain('title=');

    const tokens = readSrc('styles/tokens.css');
    expect(tokens).toContain('.linetap-sidebar-traffic-spacer');
    expect(tokens).toContain('html.linetap-native .linetap-sidebar-traffic-spacer');
  });

  test('App wraps workspace in TooltipProvider and views use SearchField instead of (/) placeholders', () => {
    expect(readSrc('App.tsx')).toContain('<TooltipProvider>');
    for (const rel of [
      'views/ConnectionsView.tsx',
      'views/ToolsView.tsx',
      'views/ActivityView.tsx',
      'components/AddConnectionModal.tsx',
    ]) {
      const src = readSrc(rel);
      expect(src).toContain('<SearchField');
      expect(src).not.toContain('(/)');
    }
  });
});
