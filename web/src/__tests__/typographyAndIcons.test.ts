import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitShortcutKeys } from '../components/ui/Kbd';

const WEB_ROOT = resolve(import.meta.dir, '../..');
const WEB_SRC = resolve(import.meta.dir, '..');

function collectSourceFiles(relDir: string): string[] {
  const dir = resolve(WEB_SRC, relDir);
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__') continue;
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(rel));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(rel);
    }
  }
  return out;
}

describe('typography (Inter Variable + Geist Mono) and iconography (Lucide + Simple Icons)', () => {
  test('bundles @fontsource-variable/inter and @fontsource-variable/geist-mono offline', () => {
    const pkg = readFileSync(resolve(WEB_ROOT, 'package.json'), 'utf8');
    expect(pkg).toContain('"@fontsource-variable/inter"');
    expect(pkg).toContain('"@fontsource-variable/geist-mono"');

    const main = readFileSync(resolve(WEB_SRC, 'main.tsx'), 'utf8');
    expect(main).toContain("import '@fontsource-variable/inter'");
    expect(main).toContain("import '@fontsource-variable/geist-mono'");
  });

  test('tokens.css configures Inter Variable, Geist Mono Variable, OpenType features, and all 7 scale tokens', () => {
    const css = readFileSync(resolve(WEB_SRC, 'styles/tokens.css'), 'utf8');
    expect(css).toContain('"Inter Variable"');
    expect(css).toContain('"Geist Mono Variable"');
    expect(css).toContain('font-optical-sizing: auto');
    expect(css).toContain('font-feature-settings: "cv02", "cv03", "cv04", "cv11"');
    expect(css).toContain('font-feature-settings: "liga" 0, "calt" 0');
    for (const token of [
      '.type-caption',
      '.type-meta',
      '.type-label',
      '.type-body',
      '.type-section',
      '.type-page',
      '.type-display',
    ]) {
      expect(css).toContain(token);
    }
  });

  test('enforces zero rogue text sizes, weights, fonts, icons, strokeWidth overrides, or native HTML title tooltips', () => {
    const files = ['App.tsx', ...collectSourceFiles('components'), ...collectSourceFiles('views')];
    const rogueSizes: string[] = [];
    const rogueFonts: string[] = [];
    const rogueIcons: string[] = [];
    const rogueTitles: string[] = [];
    const rawKbdShortcuts: string[] = [];

    const htmlTitlePattern = /<(div|span|button|a|p|li|td|th|input|section)\b[^>]*\btitle=/;

    for (const rel of files) {
      const src = readFileSync(resolve(WEB_SRC, rel), 'utf8');
      if (
        /text-\[[0-9.]+(?:px|rem)\]/.test(src) ||
        /\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/.test(src)
      ) {
        rogueSizes.push(rel);
      }
      if (
        /\bfont-(bold|extrabold|black|light|thin|serif)\b/.test(src) ||
        /font-\[/.test(src) ||
        /\bfontFamily\b/.test(src)
      ) {
        rogueFonts.push(rel);
      }
      if (/size=\{\d+\.5\}/.test(src)) {
        rogueIcons.push(rel);
      }
      if (
        rel !== 'App.tsx' &&
        rel !== 'components/ui/BrandMark.tsx' &&
        /\bstrokeWidth=/.test(src)
      ) {
        rogueIcons.push(rel);
      }
      if (htmlTitlePattern.test(src)) {
        rogueTitles.push(rel);
      }
      if (rel !== 'components/ui/Kbd.tsx' && /<kbd\b[^>]*>[^<]*⌘/.test(src)) {
        rawKbdShortcuts.push(rel);
      }
    }

    expect(rogueSizes).toEqual([]);
    expect(rogueFonts).toEqual([]);
    expect(rogueIcons).toEqual([]);
    expect(rogueTitles).toEqual([]);
    expect(rawKbdShortcuts).toEqual([]);
  });

  test('App configures global Lucide strokeWidth={1.75} and only BrandMark renders raw SVG', () => {
    const app = readFileSync(resolve(WEB_SRC, 'App.tsx'), 'utf8');
    expect(app).toContain('<LucideProvider strokeWidth={1.75}>');

    const files = ['App.tsx', ...collectSourceFiles('components'), ...collectSourceFiles('views')];
    const rawSvgFiles = files.filter(
      (rel) =>
        rel !== 'components/ui/BrandMark.tsx' &&
        readFileSync(resolve(WEB_SRC, rel), 'utf8').includes('<svg'),
    );
    expect(rawSvgFiles).toEqual([]);

    const brand = readFileSync(resolve(WEB_SRC, 'components/ui/BrandMark.tsx'), 'utf8');
    expect(brand).toContain("case 'antigravity':\n      return <SimpleIconSvg path={siGooglegemini.path}");
  });

  test('KbdShortcut splits macOS modifier combos into separate keycaps', () => {
    expect(splitShortcutKeys('⌘N')).toEqual(['⌘', 'N']);
    expect(splitShortcutKeys('⌘,')).toEqual(['⌘', ',']);
    expect(splitShortcutKeys('⌘↵')).toEqual(['⌘', '↵']);
    expect(splitShortcutKeys('Esc')).toEqual(['Esc']);
    expect(splitShortcutKeys('/')).toEqual(['/']);
  });

  test('full-screen detail headers align with content columns and AddConnectionModal focuses search immediately', () => {
    const conn = readFileSync(resolve(WEB_SRC, 'views/ConnectionsView.tsx'), 'utf8');
    expect(conn).toContain('mx-auto w-full max-w-[820px]');

    const tools = readFileSync(resolve(WEB_SRC, 'views/ToolsView.tsx'), 'utf8');
    expect(tools).toContain('mx-auto w-full max-w-[960px]');

    const addModal = readFileSync(resolve(WEB_SRC, 'components/AddConnectionModal.tsx'), 'utf8');
    expect(addModal).toContain('catSearchRef');
    expect(addModal).toContain('initialFocus=');

    const palette = readFileSync(resolve(WEB_SRC, 'components/CommandPalette.tsx'), 'utf8');
    expect(palette).toContain('finalFocus={() => !suppressFinalFocusRef.current}');
  });
});
