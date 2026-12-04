// Shafik Math Care — Admin Control Center Entry Module
import { installRippleEffect, ctx } from './core/helpers.js';
import { initSupabaseModule } from './core/supabase.js';
import { initContentOrdersModule } from './features/content-orders.js';
import { initCurriculumModule } from './features/curriculum.js';
import { initWorkspaceModule } from './features/workspace.js';
import { installAdminChrome } from './ui/chrome.js';
import './ui/pickers.js';

installRippleEffect();
initSupabaseModule();
initContentOrdersModule();
initCurriculumModule();
initWorkspaceModule();
installAdminChrome();
