import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntegrationIcon } from '../components/ui/BrandMark';
import catalog from '../lib/catalog.json';
import { CATALOG_FILTER_GROUPS, catalogCategoryToGroup } from '../lib/format';
import type { CatalogCategory } from '../types/protocol';

const WEB_SRC = resolve(import.meta.dir, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(WEB_SRC, relPath), 'utf8');
}

describe('brand icons and catalog grouping', () => {
  test('catalogCategoryToGroup maps every CatalogCategory into one of 4 concise groups', () => {
    const allCategories: readonly CatalogCategory[] = [
      'issue-tracking',
      'developer',
      'docs',
      'communication',
      'design',
      'observability',
      'payments',
      'database',
      'cloud',
      'local',
      'browser',
      'search',
    ];
    expect(CATALOG_FILTER_GROUPS.map((g) => g.id)).toEqual([
      'all',
      'work',
      'developer',
      'data',
      'local',
    ]);
    for (const cat of allCategories) {
      const grp = catalogCategoryToGroup(cat);
      expect(['work', 'developer', 'data', 'local']).toContain(grp);
    }
  });

  test('only unbranded utilities use a generic icon in the connector catalog', () => {
    const generic: string[] = [];
    for (const connector of catalog.connectors) {
      const icon = renderToStaticMarkup(createElement(IntegrationIcon, { slug: connector.icon_slug }));
      expect(icon).toContain('aria-hidden="true"');
      if (icon.includes('<img')) {
        const asset = icon.match(/<img src="([^"]+)"/)?.[1] ?? '';
        const extension = asset.endsWith('.png') ? 'png' : 'svg';
        const expectedAsset = connector.icon_slug.replace(/-local$/, '');
        expect(asset).toBe(resolve(WEB_SRC, 'components/ui/brands', `${expectedAsset}.${extension}`));
        const data = readFileSync(asset);
        if (extension === 'svg') expect(data.toString()).toContain('<path');
        else expect(data.subarray(1, 4).toString()).toBe('PNG');
      } else {
        expect(icon).toContain('<path');
      }
      if (icon.includes('lucide-')) generic.push(connector.slug);
    }
    expect(generic.sort()).toEqual(['fetch', 'filesystem', 'memory', 'time']);
  });

  test('BrandMark.tsx uses official simple-icons symbols instead of Lucide Layers for Linear', () => {
    const src = readSrc('components/ui/BrandMark.tsx');
    const requiredSymbols = [
      'siLinear',
      'siGithub',
      'siNotion',
      'siFigma',
      'siSentry',
      'siStripe',
      'siSupabase',
      'siCloudflare',
      'siPostgresql',
      'siSqlite',
      'siBrave',
      'siAtlassian',
      'siGoogledrive',
      'siDatadog',
      'siClaude',
      'siClaudecode',
      'siCursor',
      'siOpencode',
      'siWindsurf',
      'siZedindustries',
      'siUpstash',
    ];
    for (const sym of requiredSymbols) {
      expect(src).toContain(sym);
    }
    expect(src).not.toContain('<Layers');
    expect(src).toContain('SlackMark');
    expect(src).toContain('PLAYWRIGHT_PATH');
    expect(src).toContain('OPENAI_PATH');
    expect(src).toContain('VSCODE_PATH');
  });

  test('AddConnectionModal separates availableConnectors (primary) from connectedConnectors (ghost)', () => {
    const src = readSrc('components/AddConnectionModal.tsx');
    expect(src).toContain('availableConnectors');
    expect(src).toContain('connectedConnectors');
    expect(src).toContain('Already configured');
    const availIdx = src.indexOf('availableConnectors.map');
    const connIdx = src.indexOf('connectedConnectors.map');
    expect(availIdx).toBeGreaterThan(-1);
    expect(connIdx).toBeGreaterThan(availIdx);
    expect(src.slice(availIdx, connIdx)).toContain('variant="primary"');
    const tab2Idx = src.indexOf('/* TAB 2:', connIdx);
    expect(tab2Idx).toBeGreaterThan(connIdx);
    expect(src.slice(connIdx, tab2Idx)).toContain("variant={isActive ? 'secondary' : 'ghost'}");
  });
});
