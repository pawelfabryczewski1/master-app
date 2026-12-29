// Training: choose a sport, then a technique; film it, see what to work on, train it, test it, watch it improve.
import { lazy } from 'react';
import type { AppModule, ModuleRoute } from '../core/modules';
import { MODULE, TABLES, judgeAgain, tidy } from './data';
import { ProgressPage, states, TodayProgress, TodayQuick, TodayWeek, TrainingSettings, useTrainingSummary } from './overview';
import { SportPage, SportsPage } from './pages/SportsPage';
import { todayItems } from './plan';
import { w } from './texts';

const page = (path: string, Component: ModuleRoute['Component'], more: Partial<ModuleRoute> = {}): ModuleRoute => ({ path, Component, need: 'personal.use', ...more });
const HubPage = lazy(() => import('./pages/HubPage').then((m) => ({ default: m.HubPage })));
const OwnPage = lazy(() => import('./pages/OwnPage').then((m) => ({ default: m.OwnPage })));

export const skillsModule: AppModule = {
  id: MODULE,
  tabs: [
    { key: 'sports', label: w.tab.sports, icon: 'target', sections: [{ to: '/sports', label: w.tab.sports }] },
    { key: 'progress', label: w.tab.progress, icon: 'progress', sections: [{ to: '/progress', label: w.tab.progress }] },
  ],
  routes: [
    page('/sports', SportsPage),
    page('/progress', ProgressPage),
    page('/sports/new', OwnPage),
    page('/sports/edit/:id', OwnPage),
    page('/sports/clips/:id', lazy(() => import('./pages/ClipPage').then((m) => ({ default: m.ClipPage })))),
    page('/sports/clips/:id/compare', lazy(() => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })))),
    page('/sports/benchmarks/:id', lazy(() => import('./pages/BenchmarkPage').then((m) => ({ default: m.BenchmarkPage })))),
    page('/sports/record/:sport/:tech', lazy(() => import('./pages/RecordPage').then((m) => ({ default: m.RecordPage }))), { fullScreen: true }),
    page('/sports/sessions/:id', lazy(() => import('./pages/SessionPage').then((m) => ({ default: m.SessionPage }))), { fullScreen: true }),
    page('/sports/tests/:id', lazy(() => import('./pages/TestPage').then((m) => ({ default: m.TestPage }))), { fullScreen: true }),
    page('/sports/:sport', SportPage),
    page('/sports/:sport/:tech', HubPage),
    page('/sports/:sport/:tech/:tab', HubPage),
  ],
  today: {
    items: async () => todayItems(await states(), Date.now()),
    places: { progress: TodayProgress, week: TodayWeek, quick: TodayQuick },
  },
  settings: [{ id: 'training', title: w.settings.title, Component: TrainingSettings, useSummary: useTrainingSummary }],
  tables: TABLES,
  notInBackup: ['videos'],
  start: async () => { await tidy(); await judgeAgain(); },
};
