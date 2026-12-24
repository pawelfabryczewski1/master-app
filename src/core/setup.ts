// The first thing every page does, before any other part of core is loaded.
import { setConfig, type AppConfig } from './config';
import { setModules, type AppModule } from './modules';
import { loadTexts } from './i18n';

export function configureApp(config: AppConfig, modules: AppModule[]): void {
  setConfig(config);
  loadTexts();
  setModules(modules);
}
