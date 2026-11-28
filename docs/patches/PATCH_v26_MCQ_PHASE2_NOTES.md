# v26 - MCQ Phase 2: student side
Front end only: `smc-site/index.html`. Run `sql/step38_mcq_v2.sql` first (Phase 1). No other file changed.

## What changed
See the v26 entry at the top of `smc-site/CHANGELOG.md`. In short: catalogue-driven exam list, rules screen, waiting room
(scheduled + live), server-clock timer, option shuffle, autosave/resume, tab-switch warnings (3 = auto-submit), skipped count,
answer review with explanations, escaped text.

## Decisions worth knowing
* Answers stay changeable until submit (as production already worked). The standalone prototype locked an answer on first tap.
* Option shuffle is done in the browser, seeded by attempt id + question id, and only changes the display order. The key sent to the
  server is always the original index, so grading is unchanged.
* Tab-switch counting is client-side; the server records it (`warns`, `flagged`) but does not auto-submit by itself.
* The client clock is only for display. The server deadline (+30 s grace) decides what is graded.

## Known gap in step38 (not changed here, Phase 1 file)
`start_exam` returns questions in `pos` order when it RESUMES an attempt, but in random order on a fresh start when `shuffle_q` is on.
A student who refreshes mid-exam would see the questions in the original order. Fix: store the order on `mcq_attempts` at start and
reuse it on resume.

## Not covered by the automated tests
Real Supabase/RLS behaviour (the test mocks the RPCs), real phones/browsers, and the look of the new screens. Check those on staging.

## Tests
`cd tests_mcq_phase2 && npm i jsdom && node test.js` - 48 checks against the real code block in index.html.
