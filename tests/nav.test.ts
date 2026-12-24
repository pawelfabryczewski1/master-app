import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, type Permission } from '../src/core/access/permissions';
import { setModules } from '../src/core/modules';
import { homePath, screenTitle, sectionRoot, tabOf, visibleTabs } from '../src/core/shell/nav';
import { testModule } from '../dev/testModule';

const as = (role: keyof typeof DEFAULT_ROLE_PERMISSIONS, extra: Permission[] = []) => visibleTabs((p) => [...DEFAULT_ROLE_PERMISSIONS[role], ...extra].includes(p));
afterEach(() => setModules([testModule]));

describe('main navigation', () => {
  it('is only Today while there is no content', () => {
    setModules([]);
    expect(as('user').map((x) => x.key)).toEqual(['today']);
    expect(as('viewer')).toEqual([]);
    expect(homePath((p) => DEFAULT_ROLE_PERMISSIONS.viewer.includes(p))).toBe('/settings');
  });
  it('gains the tabs of a module, with only the screens this person may open', () => {
    const paths = (tabs: ReturnType<typeof as>) => tabs.map((x) => [x.key, x.sections.map((s) => s.to)]);
    expect(paths(as('user', ['notes.share']))).toEqual([['today', ['/today']], ['notes', ['/notes', '/notes-shared']]]);
    expect(paths(as('viewer'))).toEqual([['notes', ['/notes']]]);
  });
  it('highlights the right tab on detail screens', () => {
    expect(['/today', '/notes/12', '/notes-shared', '/settings'].map(tabOf)).toEqual(['today', 'notes', 'notes', undefined]);
  });
  it('names every screen for the browser tab and screen readers', () => {
    expect(['/today', '/notes/12', '/notes-shared', '/account', '/admin/users', '/x'].map(screenTitle)).toEqual(['Today', 'Notes', 'Shared', 'Settings', 'Settings', 'Today']);
  });
  it('shows the section bar on main screens only', () => {
    expect(sectionRoot('/notes-shared/', as('user', ['notes.share']))?.key).toBe('notes');
    expect(sectionRoot('/notes/1', as('user'))).toBeUndefined();
  });
});
