import type { ConnectionAccount, ConnectionGroup } from '../types/protocol';

const INTERACTIVE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="menuitem"], [role="combobox"]';

export function isInteractiveEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(INTERACTIVE_SELECTOR) !== null;
}

export function hasBlockingOverlay(storeOverlayOpen: boolean): boolean {
  if (storeOverlayOpen) return true;
  if (typeof document === 'undefined') return false;
  return (
    document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null
  );
}

export function stepLinearIndex(
  currentIndex: number,
  delta: -1 | 1,
  length: number,
): number {
  if (length <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= length) {
    return delta > 0 ? 0 : length - 1;
  }
  return Math.max(0, Math.min(length - 1, currentIndex + delta));
}

export interface CatalogStepParams {
  readonly currentIndex: number;
  readonly key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
  readonly availableCount: number;
  readonly connectedCount: number;
  readonly columns: number;
  readonly linearOnly: boolean;
}

export function stepCatalogIndex(params: CatalogStepParams): number {
  const total = params.availableCount + params.connectedCount;
  if (total <= 0) return -1;

  const cur =
    params.currentIndex >= 0 && params.currentIndex < total ? params.currentIndex : 0;

  if (params.linearOnly || params.columns <= 1) {
    if (params.key === 'ArrowDown') return Math.min(total - 1, cur + 1);
    if (params.key === 'ArrowUp') return Math.max(0, cur - 1);
    return cur;
  }

  if (cur < params.availableCount) {
    if (params.key === 'ArrowRight') {
      return Math.min(total - 1, cur + 1);
    }
    if (params.key === 'ArrowLeft') {
      return Math.max(0, cur - 1);
    }
    if (params.key === 'ArrowDown') {
      const nextInGrid = cur + params.columns;
      if (nextInGrid < params.availableCount) return nextInGrid;
      const curRow = Math.floor(cur / params.columns);
      const lastRow = Math.floor((params.availableCount - 1) / params.columns);
      if (curRow < lastRow) return params.availableCount - 1;
      if (params.connectedCount > 0) return params.availableCount;
      return cur;
    }
    const prevInGrid = cur - params.columns;
    return prevInGrid >= 0 ? prevInGrid : cur;
  }

  if (params.key === 'ArrowDown') return Math.min(total - 1, cur + 1);
  if (params.key === 'ArrowUp') {
    if (cur === params.availableCount) {
      return params.availableCount > 0 ? params.availableCount - 1 : 0;
    }
    return cur - 1;
  }
  return cur;
}

export interface ConnectionsSidebarNavItem {
  readonly kind: 'account' | 'collapsed-group';
  readonly key: string;
  readonly groupKey: string;
  readonly account: ConnectionAccount;
  readonly group: ConnectionGroup;
}

export function isMultiAccountGroup(group: ConnectionGroup): boolean {
  return (
    group.accounts.length > 1 ||
    group.accounts.some(
      (a) => a.account_label !== null && a.account_label.trim().length > 0,
    )
  );
}

export function buildConnectionsSidebarItems(
  groups: readonly ConnectionGroup[],
  isExpanded: (group: ConnectionGroup) => boolean,
  selectedAccountId: string | null,
): readonly ConnectionsSidebarNavItem[] {
  const items: ConnectionsSidebarNavItem[] = [];
  for (const group of groups) {
    if (!isMultiAccountGroup(group)) {
      const acct = group.accounts[0];
      if (acct) {
        items.push({
          kind: 'account',
          key: acct.id,
          groupKey: group.group_key,
          account: acct,
          group,
        });
      }
      continue;
    }

    if (isExpanded(group)) {
      for (const acct of group.accounts) {
        items.push({
          kind: 'account',
          key: acct.id,
          groupKey: group.group_key,
          account: acct,
          group,
        });
      }
      continue;
    }

    const preferred =
      group.accounts.find((a) => a.id === selectedAccountId) ?? group.accounts[0];
    if (preferred) {
      items.push({
        kind: 'collapsed-group',
        key: `group:${group.group_key}`,
        groupKey: group.group_key,
        account: preferred,
        group,
      });
    }
  }
  return items;
}
