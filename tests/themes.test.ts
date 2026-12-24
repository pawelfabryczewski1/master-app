import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabases, coreDb } from '../src/core/data/db';
import { updateSettings } from '../src/core/data/settings';
import { setModules } from '../src/core/modules';
import { checkTheme, contrast } from '../src/core/theme/contrast';
import { THEMES, cssVarName, pickedTheme } from '../src/core/theme/themes';
import { lookById, looks, themeFor } from '../src/core/today/looks';
import { testModule } from '../dev/testModule';

describe('themes', () => {
  it('has 14 themes with unique ids and names', () => {
    expect(THEMES).toHaveLength(14);
    expect(new Set(THEMES.map((x) => x.id)).size).toBe(14);
    expect(new Set(THEMES.map((x) => x.name)).size).toBe(14);
  });
  it('contrast maths matches WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });
  it('maps token keys to CSS variables', () => {
    expect(cssVarName('surface2')).toBe('--color-surface-2');
    expect(cssVarName('onAccent')).toBe('--color-on-accent');
  });
  for (const x of THEMES) {
    it(`${x.name} passes WCAG AA for every pair`, () => {
      expect(checkTheme(x.tokens).filter((c) => !c.ok).map((c) => `${c.label} ${c.ratio.toFixed(2)}`)).toEqual([]);
    });
  }
});

describe('which theme the app shows', () => {
  afterEach(() => setModules([testModule]));
  it('goes with the look of Today until one is picked', () => {
    expect(themeFor({}).id).toBe('midnight');
    expect(themeFor({ todayLook: 'sample-look' }).id).toBe('pure-light');
    expect(themeFor({ todayLook: 'gone' }).id).toBe('midnight');
  });
  it('a picked theme always wins', () => {
    for (const todayLook of ['standard', 'sample-look']) expect(themeFor({ todayLook, themeId: 'ocean' }).id).toBe('ocean');
    expect(pickedTheme({ themeId: 'gone' })).toBeUndefined();
  });
  it('falls back to Standard when the module of a look is gone', () => {
    expect(looks().map((l) => l.id)).toEqual(['standard', 'sample-look']);
    setModules([]);
    expect(lookById('sample-look').id).toBe('standard');
  });
  it('is stored, and going back to the default clears it', async () => {
    await updateSettings({ themeId: 'ocean' });
    expect((await coreDb().settings.get('settings'))?.themeId).toBe('ocean');
    await updateSettings({ themeId: undefined });
    expect((await coreDb().settings.get('settings'))?.themeId).toBeUndefined();
    closeDatabases();
  });
});
