import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitShortcutKeys } from '../components/ui/Kbd';
import {
  buildConnectionsSidebarItems,
  stepCatalogIndex,
  stepLinearIndex,
} from '../lib/keyboardNav';
import type { ConnectionAccount, ConnectionGroup } from '../types/protocol';

const WEB_SRC = resolve(import.meta.dir, '..');

function makeAccount(id: string, name: string, accountLabel: string | null): ConnectionAccount {
  return {
    id,
    name,
    account_label: accountLabel,
    prefix: id,
    custom_prefix: null,
    enabled: true,
    auto_restart: true,
    lazy_start: false,
    transport_kind: 'http',
    transport: {
      kind: 'http',
      url: 'https://example.com/mcp',
      headers: [],
      bearer_env: null,
      oauth_client_id: null,
      oauth_client_secret_env: null,
      oauth_scopes: [],
      oauth_client_metadata_url: null,
      oauth_redirect_port: null,
    },
    status: 'connected',
    status_label: 'Connected',
    status_message: null,
    missing_command: false,
    auth_kind: 'oauth',
    auth_status: 'authenticated',
    auth_status_label: 'Authenticated',
    auth_url: null,
    auth_scope: 'read',
    auth_issuer: 'https://example.com',
    auth_expires_at_secs: null,
    auth_has_refresh_token: true,
    auth_permission_denied: false,
    auth_last_error: null,
    diagnostic_cause: 'none',
    diagnostic_label: null,
    diagnostic_message: null,
    suggested_fix: null,
    tool_count: 10,
    active_tool_count: 10,
    active_tokens: 1000,
    suppressed_tokens: 0,
    stderr_tail: null,
    protocol_version: '2025-03-26',
    pid: null,
    rss_kb: null,
    total_calls: 0,
    error_calls: 0,
    p50_us: 0,
    p95_us: 0,
    restarts: 0,
    filters: {
      allow_tools: [],
      deny_tools: [],
      disabled_tools: [],
      allow_resources: [],
      deny_resources: [],
      allow_prompts: [],
      deny_prompts: [],
    },
  };
}

function makeGroup(
  groupKey: string,
  displayName: string,
  accounts: readonly ConnectionAccount[],
): ConnectionGroup {
  return {
    group_key: groupKey,
    display_name: displayName,
    icon_slug: groupKey,
    endpoint_key: 'https://example.com/mcp',
    transport_kind: 'http',
    connected_count: accounts.length,
    attention_count: 0,
    total_tools: accounts.length * 10,
    active_tools: accounts.length * 10,
    active_tokens: accounts.length * 1000,
    accounts,
  };
}

describe('keyboard navigation helpers', () => {
  test('stepLinearIndex handles empty, initial, middle, and boundary states', () => {
    expect(stepLinearIndex(0, 1, 0)).toBe(-1);
    expect(stepLinearIndex(-1, 1, 4)).toBe(0);
    expect(stepLinearIndex(-1, -1, 4)).toBe(3);
    expect(stepLinearIndex(1, 1, 4)).toBe(2);
    expect(stepLinearIndex(1, -1, 4)).toBe(0);
    expect(stepLinearIndex(3, 1, 4)).toBe(3);
    expect(stepLinearIndex(0, -1, 4)).toBe(0);
  });

  test('stepCatalogIndex navigates 2D empty-search grid, odd last row, and connected list', () => {
    // 3 available cards in 2 columns + 2 already-connected rows
    const base = {
      availableCount: 3,
      connectedCount: 2,
      columns: 2,
      linearOnly: false,
    };
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowRight' })).toBe(1);
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowLeft' })).toBe(0);
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowDown' })).toBe(2);
    // Partial last row: index 1 (row 0 col 1) steps down to index 2 (last available card)
    expect(stepCatalogIndex({ ...base, currentIndex: 1, key: 'ArrowDown' })).toBe(2);
    // From last available card, ArrowDown enters first already-connected row (index 3)
    expect(stepCatalogIndex({ ...base, currentIndex: 2, key: 'ArrowDown' })).toBe(3);
    expect(stepCatalogIndex({ ...base, currentIndex: 3, key: 'ArrowDown' })).toBe(4);
    expect(stepCatalogIndex({ ...base, currentIndex: 4, key: 'ArrowDown' })).toBe(4);
    // ArrowUp returns to last available card cleanly
    expect(stepCatalogIndex({ ...base, currentIndex: 3, key: 'ArrowUp' })).toBe(2);
    expect(stepCatalogIndex({ ...base, currentIndex: 2, key: 'ArrowUp' })).toBe(0);
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowUp' })).toBe(0);
  });

  test('stepCatalogIndex keeps ArrowLeft/ArrowRight inert during linear search filtering', () => {
    const base = {
      availableCount: 2,
      connectedCount: 1,
      columns: 2,
      linearOnly: true,
    };
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowRight' })).toBe(0);
    expect(stepCatalogIndex({ ...base, currentIndex: 1, key: 'ArrowLeft' })).toBe(1);
    expect(stepCatalogIndex({ ...base, currentIndex: 0, key: 'ArrowDown' })).toBe(1);
    expect(stepCatalogIndex({ ...base, currentIndex: 1, key: 'ArrowDown' })).toBe(2);
    expect(stepCatalogIndex({ ...base, currentIndex: 2, key: 'ArrowUp' })).toBe(1);
  });

  test('buildConnectionsSidebarItems respects collapsed and expanded multi-account groups', () => {
    const linearPersonal = makeAccount('linear_personal', 'Linear', 'Personal');
    const linearWork = makeAccount('linear_work', 'Linear', 'Work');
    const cloudflare = makeAccount('cloudflare', 'Cloudflare', null);
    const groups = [
      makeGroup('linear', 'Linear', [linearPersonal, linearWork]),
      makeGroup('cloudflare', 'Cloudflare', [cloudflare]),
    ];

    const collapsed = buildConnectionsSidebarItems(groups, () => false, 'linear_work');
    expect(collapsed.map((i) => ({ kind: i.kind, key: i.key, accountId: i.account.id }))).toEqual([
      { kind: 'collapsed-group', key: 'group:linear', accountId: 'linear_work' },
      { kind: 'account', key: 'cloudflare', accountId: 'cloudflare' },
    ]);

    const expanded = buildConnectionsSidebarItems(groups, () => true, 'linear_work');
    expect(expanded.map((i) => ({ kind: i.kind, key: i.key, accountId: i.account.id }))).toEqual([
      { kind: 'account', key: 'linear_personal', accountId: 'linear_personal' },
      { kind: 'account', key: 'linear_work', accountId: 'linear_work' },
      { kind: 'account', key: 'cloudflare', accountId: 'cloudflare' },
    ]);
  });

  test('splitShortcutKeys splits arrow key pairs into discrete keycaps', () => {
    expect(splitShortcutKeys('↑↓')).toEqual(['↑', '↓']);
    expect(splitShortcutKeys('←→')).toEqual(['←', '→']);
    expect(splitShortcutKeys('↵')).toEqual(['↵']);
  });
});

describe('keyboard-first UI wiring regressions', () => {
  test('SearchField removes clear button from tab order and supports layered Escape', () => {
    const src = readFileSync(resolve(WEB_SRC, 'components/ui/TextField.tsx'), 'utf8');
    expect(src).toContain('tabIndex={-1}');
    expect(src).toContain('escapeBehavior');
    expect(src).toContain('onMouseDown={(ev) => ev.preventDefault()}');
  });

  test('DialogShell supports canceling Escape dismissal for layered unwind', () => {
    const src = readFileSync(resolve(WEB_SRC, 'components/ui/DialogShell.tsx'), 'utf8');
    expect(src).toContain("details.reason === 'escape-key'");
    expect(src).toContain('details.cancel()');
    expect(src).toContain('props.onEscapeKey?.()');
  });

  test('AddConnectionModal wires active index, stepCatalogIndex, onEscapeKey, and hint footer', () => {
    const src = readFileSync(resolve(WEB_SRC, 'components/AddConnectionModal.tsx'), 'utf8');
    expect(src).toContain('activeCatalogIndex');
    expect(src).toContain('stepCatalogIndex');
    expect(src).toContain('onEscapeKey=');
    expect(src).toContain('escapeBehavior="managed"');
    expect(src).toContain('footerClassName=');
  });

  test('all four main views guard global key handlers with hasBlockingOverlay and Space/Enter use isInteractiveEventTarget', () => {
    for (const rel of [
      'views/ConnectionsView.tsx',
      'views/ToolsView.tsx',
      'views/ClientsView.tsx',
      'views/ActivityView.tsx',
    ]) {
      const src = readFileSync(resolve(WEB_SRC, rel), 'utf8');
      expect(src).toContain('hasBlockingOverlay(anyOverlayOpen)');
    }
    for (const rel of [
      'views/ConnectionsView.tsx',
      'views/ToolsView.tsx',
      'views/ClientsView.tsx',
      'components/AddConnectionModal.tsx',
    ]) {
      const src = readFileSync(resolve(WEB_SRC, rel), 'utf8');
      expect(src).toContain('isInteractiveEventTarget(ev.target)');
      expect(src).not.toContain('!(ev.target instanceof HTMLButtonElement)');
    }
    const navSrc = readFileSync(resolve(WEB_SRC, 'lib/keyboardNav.ts'), 'utf8');
    expect(navSrc).toContain('[role="switch"]');
    expect(navSrc).toContain('[role="checkbox"]');
    expect(navSrc).toContain('[role="radio"]');
    expect(navSrc).toContain('[role="tab"]');
    expect(navSrc).toContain('[role="menuitem"]');
    expect(navSrc).toContain('[role="combobox"]');
  });
});
