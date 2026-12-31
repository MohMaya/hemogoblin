import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WEB_SRC = resolve(import.meta.dir, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(WEB_SRC, relPath), 'utf8');
}

describe('motion craft and layout stability contracts', () => {
  test('App wraps workspace in MotionConfig reducedMotion="user"', () => {
    const src = readSrc('App.tsx');
    expect(src).toContain('<MotionConfig reducedMotion="user">');
  });

  test('AddConnectionModal pins dialog height, reserves scrollbar gutter, and uses gliding pills', () => {
    const src = readSrc('components/AddConnectionModal.tsx');
    expect(src).toContain('heightClass="h-[min(640px,84vh)]"');
    expect(src).toContain('[scrollbar-gutter:stable]');
    expect(src).toContain('layoutId="add-modal-tab"');
    expect(src).toContain('layoutId="add-catalog-filter"');
  });

  test('gliding layoutId indicators, smooth disclosures, toast popLayout, and press physics are wired', () => {
    expect(readSrc('views/SettingsView.tsx')).toContain('layoutId="settings-theme-pill"');
    expect(readSrc('components/Sidebar.tsx')).toContain('layoutId="sidebar-nav-pill"');

    const conn = readSrc('views/ConnectionsView.tsx');
    expect(conn).toContain('layoutId="conn-subtab-underline"');
    expect(conn).toContain('layoutId="conn-sidebar-active"');

    expect(readSrc('views/ActivityView.tsx')).toContain('layoutId="activity-filter-pill"');

    const tools = readSrc('views/ToolsView.tsx');
    expect(tools).toContain('layoutId="tools-subtab-underline"');
    expect(tools).toContain('layoutId="tools-server-filter"');
    expect(tools).toContain('layoutId="tools-chip-filter"');

    const clients = readSrc('views/ClientsView.tsx');
    expect(clients).toContain('layoutId="clients-manual-pill"');
    expect(clients).toContain('CollapsiblePanel');

    expect(readSrc('components/ToastStack.tsx')).toContain('<AnimatePresence mode="popLayout">');
    expect(readSrc('components/ui/Button.tsx')).toContain('active:scale-[0.97]');
  });

  test('peer tabs, filters, and selection switches do not bounce vertically', () => {
    for (const rel of [
      'App.tsx',
      'components/AddConnectionModal.tsx',
      'views/ConnectionsView.tsx',
      'views/ActivityView.tsx',
    ]) {
      expect(readSrc(rel)).not.toContain('initial={{ opacity: 0, y:');
    }
    expect(readSrc('components/AddConnectionModal.tsx')).toContain('initial={{ opacity: 0, x: 6 }}');
  });
});
