// The proof that content plugs in: the sample module adds one of everything, and core knows nothing about it.
import { afterEach, describe, expect, it } from 'vitest';
import { config, scoped, setConfig, type AppConfig } from '../src/core/config';
import { closeDatabases, coreDb, moduleDb } from '../src/core/data/db';
import { t } from '../src/core/i18n';
import { bootScript, splashMarkup } from '../src/core/launch/splashHtml';
import { setModules, type AppModule, type TodayItem } from '../src/core/modules';
import { configureApp } from '../src/core/setup';
import { local } from '../src/core/storage';
import { firstItem } from '../src/core/today/order';
import { appConfig } from '../src/app/config';
import { appModules } from '../src/app/modules';
import { notes, testModule } from '../dev/testModule';

afterEach(() => { closeDatabases(); configureApp(appConfig, [testModule]); });

describe('a module', () => {
  it('is not in the published app when it is only for tests', () => { expect(appModules).not.toContain(testModule); });

  it('has a database of its own, apart from the base', async () => {
    await notes.create({ title: 'One', done: false });
    expect(moduleDb('sample').name).toBe('masterapp-sample');
    expect(coreDb().name).toBe('masterapp');
    expect(await notes.list()).toHaveLength(1);
  });

  it('fills Today, from its own data', async () => {
    const items = await testModule.today!.items!();
    expect(firstItem(items)).toMatchObject({ kind: 'unfinished', title: 'One' });
    await notes.update((await notes.list())[0].id, { done: true });
    expect(firstItem(await testModule.today!.items!())).toMatchObject({ kind: 'suggestion' });
  });

  it('can not take an address, a name or an id that is taken', () => {
    const add = (m: Partial<AppModule>) => () => setModules([testModule, { id: 'other', ...m }]);
    const page = () => null;
    expect(add({})).not.toThrow();
    expect(add({ id: 'sample' })).toThrow(/sample/);
    expect(add({ id: 'Bad Name' })).toThrow();
    for (const path of ['/', '/today', '/settings/x', '/account', '/admin/x', '/notes']) expect(add({ routes: [{ path, Component: page }] }), path).toThrow();
    expect(add({ tabs: testModule.tabs })).toThrow();
    expect(add({ permissions: testModule.permissions })).toThrow();
  });
});

describe('the one card of Today', () => {
  const item = (kind: TodayItem['kind'], title = kind as string): TodayItem => ({ kind, title });
  it('puts something begun first, then the plan, done, day off, suggestion', () => {
    const all = (['suggestion', 'off', 'done', 'planned', 'unfinished'] as const).map((k) => item(k));
    for (const want of ['unfinished', 'planned', 'done', 'off', 'suggestion']) {
      expect(firstItem(all)?.kind).toBe(want);
      all.splice(all.findIndex((x) => x.kind === want), 1);
    }
    expect(firstItem([])).toBeUndefined();
  });
  it('takes the first module among equals', () => { expect(firstItem([item('planned', 'a'), item('planned', 'b')])?.title).toBe('a'); });
});

describe('another app from the same base', () => {
  const other: AppConfig = {
    ...appConfig, id: 'other-app', name: 'Other App', introVersion: 3,
    brand: { word: { width: 10, height: 10, svg: '<path d="M0 0h1"/>' }, icon: { width: 10, height: 10, svg: '' } },
    texts: { en: { ...appConfig.texts.en, tagline: 'Something else.' } },
  };
  it('needs only another configuration', () => {
    configureApp(other, []);
    expect(config().name).toBe('Other App');
    expect(t.app.tagline).toBe('Something else.');
    expect(JSON.stringify({ ...t, app: undefined }, (_k, v) => (typeof v === 'function' ? String(v) : v))).not.toMatch(/MasterApp/);
    expect(splashMarkup(other) + bootScript(other)).not.toMatch(/masterapp/i);
  });
  it('shares nothing that is stored with the first one', () => {
    local.set('language', 'en');
    local.set('x', 'mine');
    configureApp(other, []);
    expect(local.get('x')).toBeNull();
    local.set('x', 'theirs');
    expect(coreDb().name).toBe('other-app');
    expect(scoped('tv')).toBe('other-app:tv');
    setConfig(appConfig);
    expect(local.get('x')).toBe('mine');
  });
});
