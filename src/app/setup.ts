// Imported first by every page, so the configuration is there before any other code runs.
import { configureApp } from '../core/setup';
import { appConfig } from './config';
import { appModules } from './modules';

configureApp(appConfig, appModules);
