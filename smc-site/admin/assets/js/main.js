// Shafik Math Care — Admin Control Center Entry Module
import { installRippleEffect, ctx } from './core/helpers.js?v=40';
import { initSupabaseModule } from './core/supabase.js?v=40';
import { initContentOrdersModule } from './features/content-orders.js?v=42';
import { initCurriculumModule } from './features/curriculum.js?v=40';
import { initWorkspaceModule } from './features/workspace.js?v=43';
import { installAdminChrome } from './ui/chrome.js?v=40';
import './ui/pickers.js?v=40';

installRippleEffect();
initSupabaseModule();
initContentOrdersModule();
initCurriculumModule();
initWorkspaceModule();
installAdminChrome();
