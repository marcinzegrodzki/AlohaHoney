# Working on the Aloha Honey app

One beekeeper, one apiary (5 to 25 hives), iPhone at the hive with gloves, iPad for planning. Offline first.

## Rules
- Vanilla HTML, CSS and ES modules. No framework, no build step, no npm dependencies. Relative paths only.
- Dark theme tokens live in css/tokens.css. Use the tokens, never raw hex in views (hive colours excepted).
- Status is never colour alone: icon plus word. Text contrast at least 4.5:1. Real buttons, links and labels.
- Glove mode (inspection): targets at least 64px, one topic per screen, no swipe-only or long-press, autosave, undo over confirm.
- All data goes through js/db.js. db.put writes an audit entry; the audit store is append-only. Deletes are soft.
- Advice supports judgement and never replaces a product label or a vet. For notifiable disease signs
  (AFB, EFB, small hive beetle, Tropilaelaps): tell the user to stop and contact the authority. Never suggest treatment.
- Thresholds live in settings.thresholds (DEFAULT_SETTINGS in js/db.js). Do not hard-code them in views.
- Add every new file to SHELL in sw.js and raise CACHE_VERSION.
- Sync (js/sync.js) merges whole records by updatedAt through a private GitHub repo. Keep deletes soft, keep ids stable
  (rule tasks use id 'rule:' + ruleKey), and never let the sync token or the AI key into exports or the audit log.

## Layout
- js/app.js router (hash routes) and tab bar; js/nav.js go() and refresh()
- js/ui.js h(), icons, sheet, toast, segmented, multi, stepper, fmt
- js/db.js stores, audit, backup; js/logic.js domain helpers and option lists; js/advisor.js rules; js/weather.js forecast and bee scores
- js/views/*.js export async render(el, param) and may return a cleanup function

## Next milestones, in order
1. Stock: stock ledger with moves, harvest batches and jarring, feeding plan, treatment record report
2. Flora: bloom calendar, yearly first and last bloom, local notes journal
3. Seasons: season summary and comparison, printable hive card and treatment record, CSV export
4. AI and voice: Anthropic Messages API from the browser with the key in settings (photo check, next step,
   week plan, spoken note to fields), SpeechRecognition answers in the inspection
5. Real apiary map from site photos: plan editor (mapObjects store) and the 3D view driven by it
6. Light and sun (high contrast) themes; iPad two-pane layout

## Test
Serve the folder and walk the flows in a phone-sized browser: load demo data, inspect a hive end to end,
log an event, feed all hives, complete a task, export and import a backup.
