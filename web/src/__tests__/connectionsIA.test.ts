import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WEB_SRC = resolve(import.meta.dir, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(WEB_SRC, relPath), 'utf8');
}

describe('connections Option A IA and destructive sign-out', () => {
  test('Button defines ghost-danger variant with text-err', () => {
    const src = readSrc('components/ui/Button.tsx');
    expect(src).toContain("'ghost-danger'");
    expect(src).toContain("text-err hover:bg-err-bg/60");
  });

  test('ConnectionsView uses collapsible multi-account groups without an ambiguous plus button', () => {
    const src = readSrc('views/ConnectionsView.tsx');
    expect(src).toContain("{ id: 'accounts', label: 'Overview' }");
    expect(src).not.toContain('Accounts & Status');
    expect(src).not.toContain('Accounts in this integration');
    expect(src).not.toContain('<span>Add account</span>');
    expect(src).not.toContain('aria-label={`Add ${group.display_name} account`}');
    expect(src).toContain('function summarizeGroup');
    expect(src).toContain('aria-expanded={expanded}');
    expect(src).toContain('<CollapsiblePanel open={expanded}>');
  });

  test('ConnectionsView progressively discloses healthy OAuth auth and places Sign out in overflow menu and Danger zone', () => {
    const src = readSrc('views/ConnectionsView.tsx');
    expect(src).toContain('<CollapsiblePanel open={authDetailsOpen}>');
    expect(src).toContain('<Menu.Separator');
    expect(src).toContain('aria-label="Danger zone"');
    expect(src).toContain('variant="ghost-danger"');

    const menuStart = src.indexOf('<Menu.Popup');
    const menuEnd = src.indexOf('</Menu.Popup>');
    const menuBlock = src.slice(menuStart, menuEnd);
    const sepIdx = menuBlock.indexOf('<Menu.Separator');
    const signOutIdx = menuBlock.indexOf('Sign out');
    expect(sepIdx).toBeGreaterThan(-1);
    expect(signOutIdx).toBeGreaterThan(sepIdx);
  });

  test('ConnectionsView gates Add another account on OAuth, deduplicates No auth copy, and aligns left-rail icons', () => {
    const src = readSrc('views/ConnectionsView.tsx');
    expect(src).toMatch(
      /selectedAccount\.transport_kind === 'http' &&\s+selectedAccount\.auth_kind === 'oauth'/,
    );
    expect(src).toContain("selectedAccount.auth_kind === 'none'");
    expect(src).toContain('const hasMultiGroup =');
    expect(src).toContain('w-[13px] shrink-0');
  });
});
