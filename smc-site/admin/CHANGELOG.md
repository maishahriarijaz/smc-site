## Sidebar link fixed, back-link fixed (v31)
- v30's sidebar link **এক্সাম (MCQ)** was never rendered (it was added on a group change that does not occur). It now shows as the last item of the "কনটেন্ট" group, on desktop and in the phone drawer; ⌘K → "MCQ" opens the MCQ admin too.
- `admin/mcq/`: the "পরীক্ষা পেজ খুলুন" link (which opened the main panel in a new tab) is now "অ্যাডমিন প্যানেলে ফিরুন", same tab.
- Build tag `sites_v31-legacy-swap`. Full notes: `docs/CHANGELOG.md`.

## MCQ admin moved to its own page (v30)
- The in-panel **এক্সাম পোর্টাল** (MODULE 7b, step38 engine) is removed from the panel code entirely.
- Sidebar > **এক্সাম (MCQ)** is now a plain link that opens `admin/mcq/` — the standalone MCQ admin restored from `archive/mcq-legacy/admin/index.html`.
- The client site's MCQ runner (Dashboard > Public Exams MCQ part) is removed too; `/mcq` on the client deploy is an HTML redirect to the main site (`smc-site/mcq/index.html`), and the old `/mcq` `_redirects` rules were dropped so the HTML files are served.

## Orders section redesign
- Sidebar now has one **অর্ডার** entry. Inside it, two top tabs: **কোর্স** and **বই অর্ডার** (each shows its pending count).
- Course tab: status tabs **অপেক্ষমাণ / কনফার্মড / বাতিল**. Pending cards can now be cancelled directly.
- Book tab: status tabs **অপেক্ষমাণ / কনফার্মড / পাঠানো / ডেলিভারড / বাতিল**.
- The “সব” (All) tab is removed from both pages; both open on অপেক্ষমাণ. A search that finds nothing in the current tab links to the tabs where it did match.
- Restyled cards (status colour stripe, amount band), stat cards, empty states, compact mobile layout.

## Themed pickers (no system dialogs)
- Date, time and date-time inputs now open an in-page dialog (calendar + time columns, Bangla numerals, Saturday-first week) instead of the OS picker.
- All `<select>` dropdowns open an in-page list sheet (searchable above 8 options).
- Order confirmations (ship without tracking, cancel, delete) use the in-page confirm instead of `window.confirm()`.
- The real input/select stays in the DOM (hidden), so forms, `.value` and FormData are unchanged. Opt out of dropdown replacement with `data-native` on a select.

# Admin panel changelog — একটাই চেঞ্জলগ (OPS-04)

অ্যাডমিন প্যানেলের সব পরিবর্তন এখন মূল চেঞ্জলগে একসাথে রাখা হয়:
`smc-site/CHANGELOG.md` (এই ফোল্ডারের আপেক্ষিক: `../CHANGELOG.md`)।

সর্বশেষ সংস্করণ: **sites_v24_1-admin-ui-polish** — উভয় HTML-এর `<head>`-এ `window.SMC_BUILD`
কনস্ট্যান্ট আছে; কনসোলে `SMC_BUILD` লিখে কোন বিল্ড লাইভ তা যাচাই করুন।
