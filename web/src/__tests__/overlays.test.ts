import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WEB_SRC = resolve(import.meta.dir, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(WEB_SRC, relPath), 'utf8');
}

describe('overlay positioning and motion contracts', () => {
  test('DialogShell centers via Dialog.Viewport without translate or backdrop-blur', () => {
    const src = readSrc('components/ui/DialogShell.tsx');
    expect(src).toContain('Dialog.Viewport');
    expect(src).not.toContain('-translate-x-1/2');
    expect(src).not.toContain('-translate-y-1/2');
    expect(src).not.toContain('backdrop-blur');
  });

  test('tokens.css avoids translate(-50%) keyframes and defines data-starting/ending transitions', () => {
    const src = readSrc('styles/tokens.css');
    const keyframeBlocks = src.match(/@keyframes\s+[^{]+\{[\s\S]*?\n\}/g) ?? [];
    for (const block of keyframeBlocks) {
      expect(block).not.toContain('translate(-50%');
    }

    for (const cls of [
      '.linetap-backdrop',
      '.linetap-dialog',
      '.linetap-palette',
      '.linetap-drawer',
      '.linetap-menu',
    ]) {
      expect(src).toContain(`${cls}[data-starting-style]`);
      expect(src).toContain(`${cls}[data-ending-style]`);
      const endingIdx = src.indexOf(`${cls}[data-ending-style]`);
      expect(endingIdx).toBeGreaterThan(-1);
      const endingSlice = src.slice(endingIdx, endingIdx + 240);
      expect(endingSlice).toContain('pointer-events: none');
    }

    const reducedIdx = src.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reducedIdx).toBeGreaterThan(-1);
    const reducedSlice = src.slice(reducedIdx);
    expect(reducedSlice).toContain('transform: none !important');
  });

  test('CommandPalette uses Base UI Dialog.Root, Dialog.Viewport, and .linetap-palette without backdrop-blur', () => {
    const src = readSrc('components/CommandPalette.tsx');
    expect(src).toContain('Dialog.Root');
    expect(src).toContain('Dialog.Viewport');
    expect(src).toContain('linetap-palette');
    expect(src).not.toContain('backdrop-blur');
    expect(src).not.toContain('if (!commandPaletteOpen) return null;');
  });

  test('ConnectClientModal keeps DialogShell mounted across close for exit transition', () => {
    const src = readSrc('components/ConnectClientModal.tsx');
    expect(src).not.toMatch(/if\s*\(\s*!client\s*\)\s*return\s+null;/);
    expect(src).toContain('cachedClient');
    expect(src).toContain('open={client !== null}');
  });
});
