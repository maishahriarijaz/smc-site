-- Step 36 (v21): payment gateway — origin check that cannot lock the store out. Run once after step35 (safe to re-run).
--
-- WHY (what was broken)
--   step23 (PAY-04) made gw_origin_allowed() "allow-list only". gw_settings.origins is EMPTY on a fresh install, so
--   gw_create_intent() answered 'bad_return_url' for EVERY checkout. The site swallowed that error and showed
--   "waiting for admin approval" — the payment page never opened. Meanwhile gw_public_config() (step21) told the
--   payment page the request origin was fine, so the two sides disagreed. When the admin DID type an address, small
--   differences ("https://site.com/" vs "https://site.com", upper-case letters, www.) made the same two checks
--   disagree again, and the payment page showed "This payment link is not valid".
--
-- WHAT THIS DOES
--   1) gw_origin_of(): returns the HOST only, lower-case, without "www." and without a trailing dot/slash/path.
--   2) gw_origin_allowed(): https only, and the host must be
--        a) in gw_settings.origins (compared with the same normalisation), or
--        b) when the allow-list is still EMPTY: the host of the browser's own Origin header
--           (the store the student is actually on). As soon as the admin saves at least one origin the list is
--           strict again — nothing else is accepted.
--   3) gw_public_config(): publishes the same rule to the payment page (list as saved; the request origin only
--      while the list is empty), so the page and the database can never disagree.
--
-- AFTER RUNNING: Admin -> Website Settings -> "অতিরিক্ত রিটার্ন অরিজিন": still add your real site address(es)
--   (e.g. https://yourdomain.com) — that is what keeps the check strict in production.

-- ---------- 1) host normaliser ----------
create or replace function public.gw_origin_of(p_url text) returns text
language sql immutable as $$
  select regexp_replace(
           lower(coalesce(nullif(split_part(split_part(split_part(split_part(trim(coalesce(p_url, '')), '//', 2), '/', 1), '?', 1), '#', 1), ''),
                          nullif(split_part(split_part(split_part(trim(coalesce(p_url, '')), '/', 1), '?', 1), '#', 1), ''),
                          '')),
           '^www\.', '');
$$;

-- ---------- 2) the check used by gw_create_intent and gw_submit_payment ----------
create or replace function public.gw_origin_allowed(p_url text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h text := public.gw_origin_of(p_url); req text := public.gw_origin_of(public.gw_request_origin()); s public.gw_settings;
begin
  if lower(trim(coalesce(p_url, ''))) not like 'https://%' or h = '' then return false; end if;
  select * into s from public.gw_settings where id;
  if found and jsonb_typeof(s.origins) = 'array' and jsonb_array_length(s.origins) > 0 then
    -- strict mode: the admin has configured the allow-list
    return exists (select 1 from jsonb_array_elements_text(s.origins) x where public.gw_origin_of(x) = h);
  end if;
  -- nothing configured yet: accept only the store the browser is really on
  return req <> '' and req = h;
end $$;
grant execute on function public.gw_origin_allowed(text) to anon, authenticated;

-- ---------- 3) config served to the payment page ----------
create or replace function public.gw_public_config() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.gw_settings; req text := public.gw_request_origin(); n jsonb;
begin
  select * into s from public.gw_settings where id;
  if not found then
    insert into public.gw_settings (id) values (true) on conflict do nothing;
    select * into s from public.gw_settings where id;
  end if;
  n := jsonb_build_object(
    'bKash',   coalesce(s.numbers ->> 'bKash',   s.numbers ->> 'bkash',   ''),
    'Nagad',   coalesce(s.numbers ->> 'Nagad',   s.numbers ->> 'nagad',   ''),
    'Rocket',  coalesce(s.numbers ->> 'Rocket',  s.numbers ->> 'rocket',  ''),
    'Binance', coalesce(s.numbers ->> 'Binance', s.numbers ->> 'binance', ''));
  return jsonb_build_object(
    'ok', true, 'demo', s.demo, 'numbers', n, 'enabled', s.enabled,
    'fx', s.fx, 'lang', s.lang, 'shop', s.shop,
    'origins', case when jsonb_array_length(s.origins) > 0 or coalesce(req, '') = '' then s.origins
                    else s.origins || to_jsonb(req) end);
end $$;
grant execute on function public.gw_public_config() to anon, authenticated;

-- ---------- self-check (run by hand) ----------
-- select public.gw_origin_of('https://WWW.Example.com/');          -- example.com
-- select public.gw_origin_of('https://shop.example.com:8443/x?y'); -- shop.example.com:8443
-- select origins from public.gw_settings;                          -- '[]' = relaxed mode (own origin only); add your domain to make it strict
