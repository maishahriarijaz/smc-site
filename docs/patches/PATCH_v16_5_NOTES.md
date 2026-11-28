# SMC v16.5 — "Publish Lockdown" patch notes

Scope: `smc-site/index.html` (site), `smc-site/admin/index.html` (admin), `sql/step28_v16_5_publish_lockdown.sql` (new), `mcq/` (retired), README/CHANGELOG.
Build strings: `sites_v16.5-publish-lockdown` / `sites_v16.5-publish-lockdown-admin`.
Full machine diff: `SMC_v16.5_publish_lockdown.patch.diff` (pristine part-a zip vs this tree).

---

## 1. MCQ platform & exam portal — 100 % functional on the step7 backend

### Server contract (already in the DB from step7; step28 extends get_public_site)
```sql
-- step28: published, in-window MCQ exams join the public site payload
'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', e.id, 'title', e.title, 'class_name', e.class_name,
                  'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
                  'starts_at', e.starts_at, 'ends_at', e.ends_at,
                  'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id))
                order by e.starts_at nulls last, e.title)
                from public.mcq_exams e
                where e.published
                  and (e.starts_at is null or e.starts_at <= now())
                  and (e.ends_at is null or e.ends_at >= now())), '[]'::jsonb)
-- plus: attempts now cascade on exam delete
alter table public.mcq_attempts drop constraint if exists mcq_attempts_exam_id_fkey;
alter table public.mcq_attempts add constraint mcq_attempts_exam_id_fkey
  foreign key (exam_id) references public.mcq_exams(id) on delete cascade;
```
RPCs used (all authenticated-only, step7 grants): `start_exam(p_exam)` → `{ok, attempt, duration_min, started_at, questions[]}` · `submit_exam(p_attempt, p_answers)` → `{ok, score, correct, wrong}` (server grades, applies `neg_mark`, ignores late answers) · `exam_ranking(p_exam)` → top rows · `my_exam_results()` → history.

### Site (`index.html`) — new MCQ runner (replaces demo toasts)
- `var MQE = []` filled by the loader from `d.mcq_exams`; `pgEx` renders MCQ cards first (`data-a='mcq'`), ad-hoc exams as a **clean external-link button** (`<a target='_blank' rel='noopener noreferrer'>`, sample link placeholder `https://example.com/exam` — replace per exam in Admin → Student Dashboard → Exams), then "আমার MCQ ফলাফল" via `my_exam_results`.
- `mcqOpen(i)` → login gate (reuses the `pend` continuation) → `start_exam` → `mqRun(x, r)`: countdown clock (`duration_min`, auto-submit at 0; the server's own deadline is the authority), question dots, options, prev/next, submit → `mqResult` (score/correct/wrong + top-10 ranking) → `mqMyResults`.
- Removed: the old demo-only `data-a='exam'` toast path in the live pf router (external exams are plain anchors now); demo-mode branches show honest notices.
- CSS: `.mq-top / .mq-opts / .mq-dots` added next to the `.pm` button styles.

### Admin (`admin/index.html`) — Exam Portal rebuilt (A-02/A-03)
- `var MQD = { exams, qs, keys, atts, students }` loaded by `loadMcqData()` via REST (`mcq_exams`, `mcq_questions`, `mcq_answer_keys`, `mcq_attempts limit 500` + `profiles` for names).
- `renderExams()`: live table (question count, timer, attempts, negative marking, publish toggle, refresh) with **প্রশ্ন / ফলাফল / এডিট / মুছুন** actions; demo mode shows an honest empty state — the fabricated 412/538/318 seed no longer renders anywhere.
- `openExamEditor(id)`: CRUD on `mcq_exams` — title, class, **timer minutes**, max attempts, negative marking, publish, start/end window (datetime-local → ISO).
- `openMcqQuestions(examId)`: question bank modal — list + inline add/edit form; create = `POST mcq_questions` (`return=representation`) then `POST mcq_answer_keys`; edit = `PATCH` + upsert key with `Prefer: resolution=merge-duplicates,return=minimal`; delete = `DELETE mcq_questions` (key cascades).
- `openMcqResults(examId)`: per-exam attempts (student, score, correct/wrong, seconds, date) + average.
- Actions wired: `new-exam`, `edit-exam`, `del-exam` (confirm + DELETE exam), `pub-exam` (publish toggle), `qbank-exam`, `results-exam`, `mq-refresh`.
- mcq/ mini-app: **removed from the deploy** (`mcq/RETIRED.md` documents why and what replaced it).

## 2. Payment methods & footer lockdown

### Card purge (C-03)
```text
site   index.html: keys = ["bKash","Nagad","Rocket"]              (was ...,"Card")
       .pm button[data-p=Card]:hover {…}                          (CSS rule deleted)
       pmv !== "Card" guards in both GW paths                     (simplified)
       demo order fallback m || "Card" → m || "bKash"
admin  demo gateways { …, Upay: true, Card: true, … } → { bKash, Nagad, Rocket, COD }
sql    step28: create_course_order accepts ('bKash','Nagad','Rocket') ONLY
       step28: book_orders_method_check = ('COD','bKash','Nagad','Rocket')   -- 'Binance' dropped
```
### Binance retired (courses = bKash/Nagad/Rocket via gateway ONLY)
- Admin gateway card: Binance UID field, Binance checkbox, Binance rate (৳/$) field, `g_fx`/`g_binance` save + validation removed; checkbox list `['bKash','Nagad','Rocket']`.
- `#pay` page: `Binance` entry removed from the method map `M` (the tile list iterates `Object.keys(M)`) and `NUMKEY` no longer maps it; `demoCfg()` no longer injects it. (A few inert `m=='Binance'` branches remain in the template string tables — unreachable, no UI can select the method; the server also rejects any non-listed course method.)
- `gw_settings.fx` column stays (schema default) but is no longer surfaced anywhere.

### C-04 — no unpayable default method
```text
var firstGw = GW && GW.methodOn ? ["bKash","Nagad","Rocket"].filter(function (k) { return GW.methodOn(k); })[0] : "";
var pmv = ($(".pm .on", shb) || { dataset: { p: useGw ? (firstGw || "") : "" } }).dataset.p;
if (!pmv) { …; return toast("পেমেন্ট মাধ্যম এখনো চালু হয়নি — একটু পরে চেষ্টা করুন"); }
```
### Footer
- VISA/Master/Amex spans deleted; strip = bKash/Nagad/Rocket only.
- `paintNote()` (C-10) now flips the "live" note per method: only when `methodOn(k)` (enabled AND real number). Note text lists the actually-live methods.

### B-02 — book checkout manual numbers
```sql
insert into public.site_settings(key, value)
select 'pub.payment', jsonb_build_object('bkash', coalesce(g.numbers->>'bkash',''),
        'nagad', coalesce(g.numbers->>'nagad',''), 'rocket', coalesce(g.numbers->>'rocket',''))
from public.gw_settings g where g.id
on conflict (key) do nothing;   -- re-run after changing gateway numbers (sync snippet inside step28)
```

## 3. Audit blockers & dead controls

| ID | Fix |
| --- | --- |
| A-01 | Admin CSP line 20: `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.imgbb.com` — ImgBB uploads restored. |
| C-01 | step28 section 6: uncommented `update public.gw_settings set origins = …` template — put the real domain, run before first checkout (Admin → Website Settings does the same at runtime). |
| B-01 | `alter table books add column cover text`; `get_public_site` books jsonb gains `'cover', cover`; admin `T.books.row/from` map `cover`; site loader adds `cv:`; `bkCover()` renders `<img class="bk-img">` (object-fit cover) with the gradient fallback; PDP front cover shows the image automatically. |
| B-03 | New-book defaults: `au:'', rt:0, rv:0, stock:0, tag:''`; submit no longer fabricates subtitle/author; `toggle-book` no longer sets stock=100 on publish; public cards/PDP render the rating row only when `rt > 0`. |
| B-04 | PDP trust row → "bKash / Nagad / Rocket পেমেন্ট"; delivery accordion → "…ক্যাশ অন ডেলিভারিতে অথবা bKash / Nagad / Rocket-এ (Send Money)।"; home step → "bKash, Nagad বা Rocket-এ পেমেন্ট করো — বইয়ে ক্যাশ অন ডেলিভারিও আছে।" |
| A-04 | Curriculum editor → Bundles-only (`openCurriculumEditor` rewritten); the modules UI that silently discarded its data is gone; public outline still comes from Course Builder subjects/chapters. |
| A-05 | Google OAuth client-ID field removed from Website Settings HTML + save handler + demo defaults (was never persisted server-side and never read by the site). |
| PC-3 | Quick-reply handler: `bot(qa[k])` → `bot(fillPh(qa[k]))` — every chat path now sanitizes the fake number. |
| PC-4 | FAB Telegram/Facebook anchors: hard-coded brand URLs removed (`href="#"`, `display:none`); `renderContact()` shows them ONLY when settings provide a real URL, hides them otherwise. |

## 4. Deploy

1. Supabase SQL: `step25 → step26 → step27 → step28` (step28 safe to re-run; do the origins UPDATE inside it).
2. Upload `smc-site/index.html` + `assets/`, and `admin/index.html`. **Do NOT upload `mcq/`** (removed from the tree; delete old `mcq/*` files from the web root if present).
3. Console check: `SMC_BUILD` → `sites_v16.5-publish-lockdown` / `sites_v16.5-publish-lockdown-admin`.
4. Regression quick-pass: MCQ exam (create → questions → publish → attempt as student → result in admin), book order COD + manual bKash number box, course order via #pay (bKash/Nagad/Rocket tiles only), footer strip honesty (methods without numbers stay "শীঘ্রই আসছে"), ImgBB upload, social FABs only with settings URLs.
