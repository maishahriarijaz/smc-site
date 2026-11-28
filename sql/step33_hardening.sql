-- Step 33: Onboarding security hardening
-- Clears transaction-local 'smc.onb' configuration setting after onboarding update
create or replace function public.complete_onboarding(
  p_name text, p_phone text, p_division text, p_dist text, p_cls text, p_terms boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  nm  text := btrim(coalesce(p_name, ''));
  ph  text := btrim(coalesce(p_phone, ''));
  dv  text := btrim(coalesce(p_division, ''));
  di  text := btrim(coalesce(p_dist, ''));
  cl  text := btrim(coalesce(p_cls, ''));
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'name is required' using errcode = '22023'; end if;
  if ph !~ '^01[3-9][0-9]{8}$'                    then raise exception 'phone number is invalid' using errcode = '22023'; end if;
  if dv = '' or char_length(dv) > 60              then raise exception 'division is required' using errcode = '22023'; end if;
  if di = '' or char_length(di) > 60              then raise exception 'district is required' using errcode = '22023'; end if;
  if cl = '' or char_length(cl) > 40              then raise exception 'class is required' using errcode = '22023'; end if;
  if not coalesce(p_terms, false)                 then raise exception 'terms must be accepted' using errcode = '22023'; end if;

  perform set_config('smc.onb', '1', true);          -- lets protect_onboarded() through (this transaction only)
  begin
    update public.profiles
       set name = nm, phone = ph, division = dv, dist = di, cls = cl,
           onboarded_at = coalesce(onboarded_at, now()), terms_accepted_at = coalesce(terms_accepted_at, now())
     where id = uid;
  exception when unique_violation then
    perform set_config('smc.onb', '', true);
    raise exception 'this phone number is already registered' using errcode = '23505';
  end;
  perform set_config('smc.onb', '', true);
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
