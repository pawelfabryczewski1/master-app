import type { AppModule } from '../core/modules';
import { skillsModule } from '../skills/module';

/** The content of the app; see docs/MODULES.md. Sports and techniques are in src/skills/packs. */
export const appModules: AppModule[] = [skillsModule];
