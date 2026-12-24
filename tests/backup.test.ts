import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkBackup, createBackup, restoreBackup, type BackupFile } from '../src/core/data/backup';
import { closeDatabases, coreDb, moduleDb } from '../src/core/data/db';
import { updateSettings } from '../src/core/data/settings';
import { local } from '../src/core/storage';
import { mediaRepo, notes, prefs } from '../dev/testModule';

const saved = async (): Promise<BackupFile> => JSON.parse(JSON.stringify(await createBackup()));
const wipe = async () => { closeDatabases(); await Dexie.delete('masterapp'); await Dexie.delete('masterapp-sample'); localStorage.clear(); };

describe('full backup', () => {
  beforeEach(wipe);

  it('brings back settings, pictures and the data of every module, and replaces what was there', async () => {
    await updateSettings({ themeId: 'ocean', voice: false });
    local.set('launch', '{"introSeen":1}');
    const n = await notes.create({ title: 'Kept', done: false, photo: new Blob([new Uint8Array([9, 8, 7])], { type: 'image/png' }) });
    const gone = await notes.create({ title: 'Deleted', done: false });
    await notes.remove(gone.id);
    await prefs.create({ size: 'large' });
    const m = await mediaRepo.create({ kind: 'image', name: 'a.png', type: 'image/png', blob: new Blob(['abc'], { type: 'image/png' }) });
    const file = await saved();
    expect(checkBackup(file)).toBeUndefined();

    await wipe();
    await notes.create({ title: 'Will be replaced', done: true });
    expect(await restoreBackup(file)).toEqual({ records: 3, skipped: [] });
    expect((await notes.list()).map((x) => x.title)).toEqual(['Kept']);
    const photo = (await notes.get(n.id))!.photo!;
    expect([photo.type, [...new Uint8Array(await photo.arrayBuffer())]]).toEqual(['image/png', [9, 8, 7]]);
    expect(await (await mediaRepo.get(m.id))!.blob.text()).toBe('abc');
    expect((await coreDb().settings.get('settings'))).toMatchObject({ themeId: 'ocean', voice: false });
    expect(local.get('launch')).toBe('{"introSeen":1}');
    // A deleted one can still be recovered afterwards.
    await notes.restore(gone.id);
    expect(await notes.list()).toHaveLength(2);
  });

  it('refuses files of another app, newer files and anything else', async () => {
    const file = await saved();
    expect(checkBackup({ ...file, app: 'otherapp' })).toEqual({ why: 'otherApp', app: 'otherapp' });
    expect(checkBackup({ ...file, version: 2 })).toEqual({ why: 'newer' });
    expect(checkBackup({ ...file, modules: { sample: { version: 99, tables: {} } } })).toEqual({ why: 'newer' });
    for (const x of [null, 'x', [], {}, { app: 'masterapp' }, { ...file, core: { settings: [1] } }, { ...file, modules: { sample: { version: 1, tables: { notes: [{ title: 'no id' }] } } } }]) {
      expect(checkBackup(x)).toEqual({ why: 'notBackup' });
    }
    await notes.create({ title: 'Safe', done: false });
    await expect(restoreBackup({ ...file, app: 'otherapp' })).rejects.toThrow();
    expect(await notes.list()).toHaveLength(1);
  });

  it('puts everything back when a part of it fails', async () => {
    await updateSettings({ themeId: 'ocean' });
    await notes.create({ title: 'Mine', done: false });
    const file = await saved();
    file.core.settings = [{ id: 'settings', themeId: 'sand' }];
    const table = moduleDb('sample').table('prefs');
    table.hook('creating', () => { throw new Error('disk full'); });
    file.modules.sample.tables.prefs = [{ id: 'p', size: 'large' }];
    await expect(restoreBackup(file)).rejects.toThrow();
    expect((await coreDb().settings.get('settings'))?.themeId).toBe('ocean');
    expect((await notes.list()).map((x) => x.title)).toEqual(['Mine']);
  });

  it('keeps going without a module that this app does not have', async () => {
    const file = await saved();
    file.modules.old = { version: 1, tables: { things: [{ id: 'a' }] } };
    expect((await restoreBackup(file)).skipped).toEqual(['old']);
  });
});
