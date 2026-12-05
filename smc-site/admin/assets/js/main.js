// Shafik Math Care — Admin Control Center Entry Module
import { installRippleEffect, ctx } from './core/helpers.js?v=46';
import { initSupabaseModule } from './core/supabase.js?v=46';
import { initContentOrdersModule } from './features/content-orders.js?v=46';
import { initCurriculumModule } from './features/curriculum.js?v=46';
import { initWorkspaceModule } from './features/workspace.js?v=46';
import { installAdminChrome } from './ui/chrome.js?v=46';
import './ui/pickers.js?v=46';

installRippleEffect();
initSupabaseModule();
initContentOrdersModule();
initCurriculumModule();
initWorkspaceModule();
installAdminChrome();
