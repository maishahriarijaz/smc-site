# SMC v24.1 — admin panel UI polish (UI only)

Source: `SMC_Admin_Panel_Polished.html` (standalone demo, build `sites_v22-gateway-hardening-admin`).

Files changed: `smc-site/admin/index.html` only. **No backend / data-path changes.**

## What was applied (UI side only)

1. **CSS polish layer (+238 lines, pure additions, byte-identical to the demo file)**
   - *Sheet polish v9 / v9.1*: every edit / add / confirm sheet (teacher, course, book, student, exam, order, routine, CMS — all render through `#sh`) gets: sticky sheet header on phones, one field rhythm (48px inputs, 14px radius), required-star markers, disabled/readonly states, a compact horizontal image-uploader dropzone, and a **docked sticky save bar** (`.sh-act`) that no longer floats over the form.
   - *Settings polish*: `#f-settings` card headers (tinted icon box + subtitle), `.chk-pill` payment-method pill cards, `.sw-row` switch row with title + description, `.set-note` info cards, full-width save buttons, 3-column checkbox grid.
   - *Global polish*: `.empty-st` empty states, focus-visible rings, button press feedback, hidden scrollbars on tab rows, `prefers-reduced-motion` guard, back-to-top placement next to docked save bars, odd-child full-width grid rule, mobile tap targets (44px), label-hint tidy (long "(…)" suffixes become a quiet second line).
2. **Form section dividers (`.f-sec`)** in the course editor (মূল তথ্য / ব্যানার / মূল্য ও কোর্স তথ্য / ছবি ও বিবরণ) and book editor (কভার / বইয়ের তথ্য / মূল্য ও স্টক / বিবরণ).
3. **Gateway settings markup**: "পেমেন্ট মাধ্যম চালু" checkboxes → `.chk-set` / `.chk-pill`; টেস্ট মোড checkbox → `.sw-row` switch (`.sw`); note → `.set-note`. Field `name`s (`g_bKash`, `g_Nagad`, `g_Rocket`, `g_demo`) unchanged, so the existing save handler reads them exactly as before.
4. **Small render touches**: verify-order button now shows its label ("অনুমোদন") next to the check icon (both rows); MCQ demo fallback gets an `.empty-st` empty state; delivery-charge and gateway notes → `.set-note`; redundant "(ImgBB)" suffixes dropped from uploader labels (the ImgBB hints/paragraphs stay — they are accurate on the live panel).
5. **Tail script**: the label-tidy snippet inside `stickify()` (splits long "(…)" label suffixes into main + small line inside sheets).
6. **Build tag** (OPS-04): `sites_v22-gateway-hardening-admin` → `sites_v24_1-admin-ui-polish`. Verify in console with `SMC_BUILD`.

## What was deliberately NOT applied (demo-only behaviour)

- `api()` fetch → `Promise.reject` demo stub (live panel keeps the real Supabase `fetch`).
- ImgBB upload → local canvas/dataURL storage (live panel keeps the ImgBB XHR upload, the `smcAskImgbbKey` overlay and the media-page "API Key কনফিগারেশন" button).
- Settings ImgBB API-key field → "no server needed" note (field kept — it is functional on the live panel).
- Storage-wording changes that are only true in the demo ("ছবি এই ব্রাউজারে সেভ হবে", "লোকাল স্টোরেজ", "ডেমো পেমেন্ট" wording in the login hint, backup-note ImgBB warning removed) — the live wording stays.
- Demo CSP meta / empty `SMC_CONFIG` / removed CFG-01 guard — the live head (config guard, SEC-03, CSP) is untouched.

## Verify

- Console: `SMC_BUILD` → `sites_v24_1-admin-ui-polish`.
- Open any course / book editor → red section dividers, docked save bar.
- Settings → পেমেন্ট গেটওয়ে নম্বর → pill cards + switch row.
- Orders → যাচাই button labelled "অনুমোদন".
