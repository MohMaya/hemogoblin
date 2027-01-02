import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const WEB_SRC = resolve(import.meta.dir, '..');

function makeNode(opts: {
  readonly inDragRegion: boolean;
  readonly excludedSelector?: string;
}): { closest(selector: string): object | null } {
  return {
    closest(selector: string): object | null {
      if (selector.includes('data-linetap-drag')) {
        return opts.inDragRegion ? {} : null;
      }
      if (opts.excludedSelector && selector.includes(opts.excludedSelector)) {
        return {};
      }
      return null;
    },
  };
}

describe('native macOS window dragging', () => {
  test('macos_webview.m registers linetapWindow, captures left mouseDown, drags, and handles double-click', () => {
    const src = readFileSync(resolve(REPO_ROOT, 'native/macos_webview.m'), 'utf8');
    expect(src).toContain('name:@"linetapWindow"');
    expect(src).toContain('lastLeftMouseDownEvent');
    expect(src).toContain('- (void)sendEvent:(NSEvent *)event');
    expect(src).toContain('performWindowDragWithEvent:');
    expect(src).toContain('AppleActionOnDoubleClick');
  });

  test('windowDrag.ts exports isWindowDragTarget and installNativeWindowDrag with correct filtering', async () => {
    const modulePath = resolve(WEB_SRC, 'lib/windowDrag.ts');
    expect(existsSync(modulePath)).toBe(true);
    const mod = await import('../lib/windowDrag');
    expect(typeof mod.isWindowDragTarget).toBe('function');
    expect(typeof mod.installNativeWindowDrag).toBe('function');

    // Empty drag region & non-interactive title text inside drag region -> draggable
    expect(mod.isWindowDragTarget(makeNode({ inDragRegion: true }))).toBe(true);

    // Outside drag region -> not draggable
    expect(mod.isWindowDragTarget(makeNode({ inDragRegion: false }))).toBe(false);
    expect(mod.isWindowDragTarget(null)).toBe(false);

    // Every interactive control selector inside a drag region -> not draggable
    const excluded = [
      'button',
      'a',
      'input',
      'select',
      'textarea',
      'label',
      '[role="button"]',
      '[role="switch"]',
      '[role="tab"]',
      '[role="menuitem"]',
      '[role="combobox"]',
      '[contenteditable="true"]',
      '[data-linetap-no-drag="true"]',
    ];
    for (const sel of excluded) {
      expect(mod.isWindowDragTarget(makeNode({ inDragRegion: true, excludedSelector: sel }))).toBe(
        false,
      );
    }
  });
});
