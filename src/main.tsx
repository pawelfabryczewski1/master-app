import './app/setup';
import './index.css';
import { appModules } from './app/modules';
import { setModules } from './core/modules';
import { startApp } from './core/start';

async function start() {
  // A sample module that uses every connection. Only in the development server; the build leaves it out.
  if (import.meta.env.DEV) setModules([...appModules, (await import('../dev/testModule')).testModule]);
  await startApp();
}
void start();
