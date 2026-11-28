-- ============================================================
-- Step 48: Drop dead / retired RPCs (safe, idempotent)
-- Run after step47_v35_scheduled_exams.sql.
-- ============================================================

-- Dead helper left behind when login_email() was dropped in step30
drop function if exists public._req_ip();

-- Retired live-exam RPCs replaced by scheduled exams in step47
drop function if exists public.admin_live_start(uuid);
drop function if exists public.admin_live_end(uuid);
drop function if exists public.admin_live_reset(uuid);
