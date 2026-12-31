import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const toLinear = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractThemeVars(css: string, marker: string): Record<string, string> {
  const start = css.indexOf(marker);
  if (start < 0) throw new Error(`Missing block ${marker}`);
  const openBrace = css.indexOf('{', start);
  const closeBrace = css.indexOf('}', openBrace);
  const block = css.slice(openBrace + 1, closeBrace);
  const out: Record<string, string> = {};
  const regex = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  let match = regex.exec(block);
  while (match !== null) {
    const key = match[1];
    const val = match[2];
    if (key && val) out[key] = val;
    match = regex.exec(block);
  }
  return out;
}

describe('WCAG AA Contrast (>= 4.5:1) on Dark and Light theme tokens', () => {
  const cssPath = join(import.meta.dir, '..', 'styles', 'tokens.css');
  const css = readFileSync(cssPath, 'utf8');
  const dark = extractThemeVars(css, '[data-theme="dark"]');
  const light = extractThemeVars(css, '[data-theme="light"]');

  const checkPairs = (
    themeName: string,
    vars: Record<string, string>,
    pairs: readonly (readonly [string, string])[],
  ) => {
    for (const [fgKey, bgKey] of pairs) {
      const fg = fgKey.startsWith('#') ? fgKey : vars[fgKey];
      const bg = bgKey.startsWith('#') ? bgKey : vars[bgKey];
      expect(fg, `${themeName} missing ${fgKey}`).toBeDefined();
      expect(bg, `${themeName} missing ${bgKey}`).toBeDefined();
      const ratio = contrastRatio(fg!, bg!);
      expect(
        ratio,
        `${themeName} contrast ${fgKey} (${fg}) on ${bgKey} (${bg}) was ${ratio.toFixed(2)}:1 (< 4.5:1)`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  };

  const pairs: readonly (readonly [string, string])[] = [
    ['--text-primary', '--bg-app'],
    ['--text-primary', '--bg-surface'],
    ['--text-primary', '--bg-elevated'],
    ['--text-primary', '--bg-active'],
    ['--text-secondary', '--bg-app'],
    ['--text-secondary', '--bg-surface'],
    ['--text-secondary', '--bg-elevated'],
    ['--text-muted', '--bg-app'],
    ['--text-muted', '--bg-surface'],
    ['--text-muted', '--bg-elevated'],
    ['--text-muted', '--bg-hover'],
    ['--text-muted', '--bg-active'],
    ['--text-placeholder', '--bg-surface'],
    ['--text-placeholder', '--bg-elevated'],
    ['--text-disabled', '--bg-app'],
    ['--text-disabled', '--bg-surface'],
    ['--text-disabled', '--bg-elevated'],
    ['--btn-primary-text', '--btn-primary-bg'],
    ['#ffffff', '--accent-solid'],
    ['#ffffff', '--danger-solid'],
    ['--accent', '--bg-surface'],
    ['--accent', '--bg-elevated'],
    ['--status-ok-text', '--status-ok-bg'],
    ['--status-ok-text', '--bg-surface'],
    ['--status-warn-text', '--status-warn-bg'],
    ['--status-warn-text', '--bg-surface'],
    ['--status-err-text', '--status-err-bg'],
    ['--status-err-text', '--bg-surface'],
    ['--json-key', '--bg-code'],
    ['--json-string', '--bg-code'],
    ['--json-number', '--bg-code'],
    ['--json-bool', '--bg-code'],
    ['--json-null', '--bg-code'],
  ];

  test('Dark theme meets WCAG AA (>= 4.5:1) on every token pair', () => {
    checkPairs('Dark', dark, pairs);
  });

  test('Light theme meets WCAG AA (>= 4.5:1) on every token pair', () => {
    checkPairs('Light', light, pairs);
  });
});
