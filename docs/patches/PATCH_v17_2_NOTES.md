# SMC v17.2 — "CMS complete" patch notes

Scope: `smc-site/index.html`, `smc-site/admin/index.html`, `smc-site/CHANGELOG.md`, `README.md`.
Full machine diff: `SMC_v17.2_cms_complete.patch.diff` (pristine v17 zip vs this tree).
Build strings: `sites_v17.2-cms-complete` / `sites_v17.2-cms-complete-admin`.
**No SQL migration** — the new content lives in existing `site_settings` rows (`pub.*`), written by the admin UI at runtime.

## Why

The v16.4 audit question "what must be admin-controlled but is not?" left four gaps:

| # | Gap before v17.2 | After v17.2 |
| --- | --- | --- |
| 1 | Privacy / Terms / Refund policy texts hard-coded in the site JS; only reachable by typing "Privacy" into the chatbot | Three editor cards in **Admin → Website Content**; the site renders the admin text (paragraph per line) in the same policy sheets; default text shows until filled |
| 2 | Footer policy links: dead `href="#top"` | Each link opens its policy sheet (`showInfo('privacy' / 'terms' / 'refund')`) |
| 3 | App Store / Google Play badges always visible, dead `#top` links when no URL set | Badges + "অ্যাপ ডাউনলোড" heading hidden until `settings.contact.appStore` / `playStore` has a real URL |
| 4 | Chatbot welcome line + unknown-question fallback hard-coded (2 call sites each) | Two fields on the chatbot Q&A page (কুপন ও নোটিশ), saved to `pub.chat_welcome` / `pub.chat_fallback`, synced with the existing site_settings push, rendered by the site loader |

## Implementation map (site)

* `showInfo()` now prefers `window.SMC_INFO[k]` over the built-in `info[k]` defaults for `privacy` / `terms` / `refund`.
* The `get_public_site` loader fills `SMC_INFO` from `settings.privacy / terms / refund` (line-split into `<p class='tx2'>` paragraphs, HTML-escaped) and `SMC_CHAT` from `settings.chat_welcome / chat_fallback`.
* Both `bot(...)` welcome call sites and the fallback answer read `SMC_CHAT` with the old text as the default.
* Footer painter hides badge anchors (and the block heading) when no store URL exists.
* New tiny script wires `footer .lg2 a` → `showInfo(k)`.

## Implementation map (admin)

* `CKEYS` += `privacy`, `terms`, `refund` → `contentRows()` syncs them as `pub.*` rows; the loader reads them back into `cx()`; the Website Content page renders three new cards (single-document textarea editor, reuses `editList`).
* Chatbot page: "চ্যাট খোলার প্রথম মেসেজ ও ফলব্যাক উত্তর" form (`DB.chatMeta`), saved with the Q&A list, synced as the two `pub.*` rows.

## Deploy

1. Nothing to run on Supabase. Upload the two HTML files (config stays empty until you paste `SMC_CONFIG`, as in v17).
2. Console check: `SMC_BUILD` → `sites_v17.2-cms-complete` / `sites_v17.2-cms-complete-admin`.
3. Fill the three policy texts and the two chat lines in Admin → Website Content / chatbot page; click the footer links to verify; check the app badges hide while no store URL is set.

## Known non-issues

* The `<!doctype html>` "syntax error" reported by naive script extractors is the invoice pop-up template (`document.write`), present in every previous version — not a real defect.
* The MCQ `start_exam` onboarding gate and the post-OAuth `pend` continuation are **still open** (v17 known limits) — separate fix, needs an SQL function rewrite.
