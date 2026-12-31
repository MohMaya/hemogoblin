import { describe, expect, test } from 'bun:test';
import type { ImportableServerInfo } from '../types/protocol';
import {
  deriveAccountToolPrefix,
  displayConnectionTitle,
  formatAuthHint,
  formatAuthKind,
  formatBytes,
  formatClientStatus,
  formatLatencyUs,
  formatRelativeTime,
  formatServerStatus,
  formatStandaloneSummary,
  formatTokens,
  pluralize,
  prettyJson,
  shortenHomePath,
  smartParseServerInput,
  joinShellArguments,
  splitShellArguments,
  stripToolPrefix,
  tokenizeJson,
  validateGatewayHost,
  validateGatewayPort,
  validateToolSeparator,
} from '../lib/format';

describe('Microcopy and formatting helpers', () => {
  test('local command edits preserve empty arguments and paths with quotes or spaces', () => {
    const args = ['--db', "/tmp/My Data/O'Brien.db", '', 'a"b', 'path\\to', 'a\tb', '$HOME'];
    expect(splitShellArguments(joinShellArguments(args))).toEqual(args);
  });

  test('pluralize handles singular, zero, and plural cleanly', () => {
    expect(pluralize(1, 'tool')).toBe('1 tool');
    expect(pluralize(0, 'tool')).toBe('0 tools');
    expect(pluralize(18, 'tool')).toBe('18 tools');
    expect(pluralize(1, 'error')).toBe('1 error');
    expect(pluralize(2, 'error')).toBe('2 errors');
    expect(pluralize(1, 'account')).toBe('1 account');
    expect(pluralize(3, 'account')).toBe('3 accounts');
  });

  test('formatLatencyUs uses µs (never us), ms, and s accurately', () => {
    expect(formatLatencyUs(0)).toBe('0 µs');
    expect(formatLatencyUs(480)).toBe('480 µs');
    expect(formatLatencyUs(999)).toBe('999 µs');
    expect(formatLatencyUs(14_200)).toBe('14.2 ms');
    expect(formatLatencyUs(142_000)).toBe('142 ms');
    expect(formatLatencyUs(1_450_000)).toBe('1.45 s');
    expect(formatLatencyUs(480).includes(' us')).toBe(false);
  });

  test('formatTokens, formatBytes, and formatRelativeTime', () => {
    expect(formatTokens(0)).toBe('0 tok');
    expect(formatTokens(620)).toBe('620 tok');
    expect(formatTokens(18_400)).toBe('18.4k tok');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatRelativeTime(10_000, 10_500)).toBe('just now');
    expect(formatRelativeTime(10_000, 36_000)).toBe('26s ago');
    expect(formatRelativeTime(0, 5 * 60_000)).toBe('5m ago');
  });

  test('consistent auth vocabulary', () => {
    expect(formatAuthHint('oauth')).toBe('OAuth');
    expect(formatAuthHint('api_key')).toBe('API key');
    expect(formatAuthHint('none')).toBe('No auth');
    expect(formatAuthKind('header_key')).toBe('API key');
    expect(formatAuthKind('bearer_env')).toBe('API key');
    expect(formatAuthKind('oauth')).toBe('OAuth');
    expect(formatAuthKind('none')).toBe('No auth');
  });

  test('smartParseServerInput parses HTTP URLs and quoted shell commands', () => {
    const httpParsed = smartParseServerInput('https://mcp.linear.app/mcp');
    expect(httpParsed.transportKind).toBe('http');
    expect(httpParsed.url).toBe('https://mcp.linear.app/mcp');
    expect(httpParsed.derivedName).toBe('Linear');
    expect(httpParsed.derivedId).toBe('linear');
    expect(httpParsed.derivedPrefix).toBe('linear');

    const stdioParsed = smartParseServerInput(
      'npx -y @modelcontextprotocol/server-filesystem "/Users/demo/My Projects"',
    );
    expect(stdioParsed.transportKind).toBe('stdio');
    expect(stdioParsed.command).toBe('npx');
    expect(stdioParsed.args).toEqual([
      '-y',
      '@modelcontextprotocol/server-filesystem',
      '/Users/demo/My Projects',
    ]);
    expect(stdioParsed.derivedName).toBe('Filesystem');
    expect(stdioParsed.derivedId).toBe('filesystem');
  });

  test('stripToolPrefix handles multi-underscore prefixes and custom separators', () => {
    expect(stripToolPrefix('linear_work__list_issues', '__')).toBe('list_issues');
    expect(stripToolPrefix('github--search_issues', '--')).toBe('search_issues');
    expect(stripToolPrefix('unprefixed_tool', '__')).toBe('unprefixed_tool');
  });

  test('prettyJson and tokenizeJson preserve exact displayed JSON text', () => {
    const raw = '{"a":1,"b":"hi","c":true,"d":null}';
    const formatted = prettyJson(raw);
    expect(formatted).toContain('\n  "a": 1,');
    const tokens = tokenizeJson(formatted);
    const reassembled = tokens.map((t) => t.text).join('');
    expect(reassembled).toBe(formatted);
    expect(prettyJson('not json')).toBe('not json');
  });

  test('gateway settings validators catch invalid inputs before commit', () => {
    expect(validateGatewayHost('127.0.0.1')).toBeNull();
    expect(validateGatewayHost('localhost')).toBeNull();
    expect(validateGatewayHost('::1')).toBeNull();
    expect(validateGatewayHost('999.0.0.1')).not.toBeNull();
    expect(validateGatewayHost('bad host')).not.toBeNull();

    expect(validateGatewayPort('7420')).toEqual({ port: 7420, error: null });
    expect(validateGatewayPort('0').error).not.toBeNull();
    expect(validateGatewayPort('70000').error).not.toBeNull();
    expect(validateGatewayPort('abc').error).not.toBeNull();

    expect(validateToolSeparator('__')).toBeNull();
    expect(validateToolSeparator('--')).toBeNull();
    expect(validateToolSeparator('')).not.toBeNull();
    expect(validateToolSeparator('a b')).not.toBeNull();
    expect(validateToolSeparator('a/b')).not.toBeNull();
  });

  test('formatServerStatus distinguishes enabled Stopped from disabled Paused', () => {
    expect(formatServerStatus('stopped', true)).toBe('Stopped');
    expect(formatServerStatus('stopped', false)).toBe('Paused');
    expect(formatServerStatus('connected', true)).toBe('Connected');
    expect(formatServerStatus('error', true)).toBe('Needs attention');
    expect(formatServerStatus('needs_auth', true)).toBe('Sign in required');
  });

  test('deriveAccountToolPrefix and displayConnectionTitle format multi-account names cleanly', () => {
    expect(deriveAccountToolPrefix('Linear', 'Personal', 'linear')).toBe('linear_personal');
    expect(deriveAccountToolPrefix('Linear', 'Work (SmartAC)', 'linear_2')).toBe(
      'linear_work_smartac',
    );
    expect(deriveAccountToolPrefix('Linear', 'linear_ops', 'linear_2')).toBe('linear_ops');
    expect(deriveAccountToolPrefix('Linear', '  ', 'linear_2')).toBe('linear_2');
    expect(deriveAccountToolPrefix('Linear', null, 'linear')).toBe('linear');

    expect(displayConnectionTitle('Linear', 'Personal')).toBe('Linear · Personal');
    expect(displayConnectionTitle('Linear', null)).toBe('Linear');
    expect(displayConnectionTitle('Linear', null, 'linear_2')).toBe('Linear · linear_2');
    expect(displayConnectionTitle('Linear', 'Work (SmartAC)', 'linear_2')).toBe(
      'Linear · Work (SmartAC)',
    );
  });

  test('formatClientStatus, shortenHomePath, and formatStandaloneSummary format client rows cleanly', () => {
    expect(formatClientStatus('not_found')).toBe('Not installed');
    expect(formatClientStatus('connected')).toBe('Connected');
    expect(formatClientStatus('mixed')).toBe('Needs cleanup');
    expect(formatClientStatus('standalone')).toBe('Ready to migrate');
    expect(formatClientStatus('empty')).toBe('Ready to connect');

    expect(shortenHomePath('/Users/mohmaya/.codex/config.toml')).toBe('~/.codex/config.toml');
    expect(shortenHomePath('/home/alice/.config/opencode/opencode.json')).toBe(
      '~/.config/opencode/opencode.json',
    );
    expect(shortenHomePath('C:\\Users\\alice\\.cursor\\mcp.json')).toBe('~/.cursor\\mcp.json');
    expect(shortenHomePath('/opt/custom/mcp.json')).toBe('/opt/custom/mcp.json');
    expect(shortenHomePath('/tmp/demo-home/.config/opencode/opencode.json', '/tmp/demo-home')).toBe(
      '~/.config/opencode/opencode.json',
    );
    expect(shortenHomePath('/tmp/demo-home/.codex/config.toml', '/tmp/demo-home/')).toBe(
      '~/.codex/config.toml',
    );
    expect(shortenHomePath('/tmp/demo-home-other/.codex/config.toml', '/tmp/demo-home')).toBe(
      '/tmp/demo-home-other/.codex/config.toml',
    );

    expect(formatStandaloneSummary([])).toBe('');
    const makeSrv = (id: string, name: string): ImportableServerInfo => ({
      id,
      name,
      transport_kind: 'http',
      target: 'https://example.com/mcp',
      already_imported: false,
      workspace_bound: false,
      source_path: '/Users/mohmaya/.codex/config.toml',
      scope: 'global',
    });
    expect(formatStandaloneSummary([makeSrv('github', 'GitHub')])).toBe(
      '1 standalone server (github)',
    );
    expect(formatStandaloneSummary([makeSrv('github', 'GitHub'), makeSrv('linear', 'Linear')])).toBe(
      '2 standalone servers (github, linear)',
    );
    expect(
      formatStandaloneSummary([
        makeSrv('github', 'GitHub'),
        makeSrv('linear', 'Linear'),
        makeSrv('slack', 'Slack'),
        makeSrv('figma', 'Figma'),
      ]),
    ).toBe('4 standalone servers (github, linear, +2 more)');
  });
});
