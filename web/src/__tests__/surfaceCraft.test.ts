import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WEB_SRC = resolve(import.meta.dir, '..');

function collectTsxFiles(relDir: string): string[] {
  const dir = resolve(WEB_SRC, relDir);
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(rel));
    } else if (entry.name.endsWith('.tsx')) {
      out.push(rel);
    }
  }
  return out;
}

describe('surface craft: clipped rounded cards and dotted canvas', () => {
  test('single-choice menus share an inset chevron without blocking native interaction', () => {
    const fields = [...collectTsxFiles('views'), ...collectTsxFiles('components')].filter((rel) =>
      /<select\b/.test(readFileSync(resolve(WEB_SRC, rel), 'utf8')),
    );
    expect(fields).toEqual(['components/ui/SelectField.tsx']);
    const field = readFileSync(resolve(WEB_SRC, 'components/ui/SelectField.tsx'), 'utf8');
    expect(field).toContain('appearance-none');
    expect(field).toContain('pr-10');
    expect(field).toContain('<ChevronDown');
    expect(field).toContain('pointer-events-none');
    expect(field).toContain('right-2.5');
    expect(field).toContain('aria-hidden="true"');
  });

  test('every rounded divide-y container clips child row fills', () => {
    const files = [...collectTsxFiles('views'), ...collectTsxFiles('components')];
    const offending: string[] = [];

    for (const rel of files) {
      const lines = readFileSync(resolve(WEB_SRC, rel), 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (line.includes('divide-y') && line.includes('rounded-[')) {
          const clipped =
            line.includes('overflow-hidden') ||
            line.includes('overflow-y-auto') ||
            line.includes('overflow-auto');
          if (!clipped) {
            offending.push(`${rel}:${i + 1}: ${line.trim()}`);
          }
        }
      }
    }

    expect(offending).toEqual([]);
  });

  test('tokens.css defines --dot-grid for dark and light themes and .linetap-dot-canvas', () => {
    const src = readFileSync(resolve(WEB_SRC, 'styles/tokens.css'), 'utf8');
    const darkBlock = src.slice(src.indexOf(':root,'), src.indexOf('[data-theme="light"]'));
    const lightBlock = src.slice(src.indexOf('[data-theme="light"]'), src.indexOf('@layer base'));
    expect(darkBlock).toContain('--dot-grid:');
    expect(lightBlock).toContain('--dot-grid:');
    expect(src).toContain('.linetap-dot-canvas');
    const canvasIdx = src.indexOf('.linetap-dot-canvas');
    expect(src.slice(canvasIdx, canvasIdx + 240)).toContain('radial-gradient');
  });

  test('primary content/detail panels apply linetap-dot-canvas', () => {
    const required = [
      'views/ConnectionsView.tsx',
      'views/ClientsView.tsx',
      'views/SettingsView.tsx',
      'views/ActivityView.tsx',
    ];
    for (const rel of required) {
      const src = readFileSync(resolve(WEB_SRC, rel), 'utf8');
      expect(src).toContain('linetap-dot-canvas');
    }
  });
});
