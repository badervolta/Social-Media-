# Streamline test matrix

What Streamline must do, and how each behaviour is checked. Every row has an ID that appears in the name of the test that proves it.

**How each row is checked**
- **Browser:** automated, in `tests/app.spec.ts`. It runs the real page in Chromium against an in-memory copy of the database, so it never touches live data.
- **Database:** automated, in Volta Compass `supabase/tests/streamline_access.sql`. It runs against the live database as each kind of user, and every change it makes is undone.
- **Sync:** automated, in Volta Compass `supabase/functions/streamline-sync/tests/`. It uses simulated Facebook, Instagram and LinkedIn, so no real accounts are contacted.
- **Manual:** checked by a person. Audio playback and real sign-in emails can't be automated without a real inbox or speakers.

## How to run

| Suite | Where | Command | Checks |
|---|---|---|---|
| Browser | this repo | `npm install && npx playwright install chromium && npm test` | 71 |
| Database | Volta Compass repo | `supabase/tests/run_streamline_access.sh` (Supabase CLI signed in and linked to Compass) | 76 |
| Sync | Volta Compass repo | `deno test --no-config --allow-env supabase/functions/streamline-sync/tests/` | 56 |

First full run, 8 Dec 2026: all 203 checks pass. The suite found three problems in the app, all now fixed:
- items older than two days all said "yesterday" (B12);
- replies to LinkedIn commenters began "Hi LinkedIn," because LinkedIn doesn't share names (D1);
- the "How it works" page still said nothing was connected or synced (H4).

Not covered automatically: A10, G4 and K15 (manual). The sync's share rule is checked for Mention and Tag only, because the sync never produces the Share or Story mention types.

## A. Sign-in

| ID | Behaviour | Check |
|---|---|---|
| A1 | Signed-out visitors see only the sign-in screen, never the dashboard or any data | Browser |
| A2 | An invalid email address is rejected on the page, and no sign-in email is requested | Browser |
| A3 | A valid email requests a one-time link, never creates a new account, and returns to this page | Browser |
| A4 | An email that hasn't been invited gets "has not been invited" | Browser |
| A5 | Too many requests gets "wait a few minutes" | Browser |
| A6 | An expired or bad link shows its error and asks for a new link | Browser |
| A7 | "Continue with Google" appears only when Google sign-in is switched on | Browser |
| A8 | Signing in shows the dashboard and the user's email. Signing out returns to the sign-in screen and clears the inbox | Browser |
| A9 | If the sign-in service can't load, the page says so and the button is disabled | Browser |
| A10 | A real magic-link email arrives and signs the person in | Manual |
| A11 | Someone signed in with a Volta account but not on the Streamline team is told they haven't been invited, and sees no inbox, even after the minute refresh | Browser |

## B. Inbox

| ID | Behaviour | Check |
|---|---|---|
| B1 | Items are listed by priority (urgent, needs response, informational, then reviewed), newest first within each | Browser |
| B2 | "Sort: newest" lists by time only | Browser |
| B3 | The platform, priority, type and status filters each narrow the list, and they combine | Browser |
| B4 | Search matches sender, text, post context and reason, ignoring case | Browser |
| B5 | "Showing n of m" and the filter chips are accurate. Removing one chip, or "Clear all", restores the list | Browser |
| B6 | Empty states: nothing connected shows "Connect Volta's accounts"; connected but empty shows "all caught up"; no match shows "Clear filters" | Browser |
| B7 | The four summary tiles show the right counts and act as filters | Browser |
| B8 | The sidebar counts (open items, moderation queue, open items per platform) are right, and clicking a platform filters to it | Browser |
| B9 | New items carry the "new" dot | Browser |
| B10 | Flagged comments are hidden in the list until revealed | Browser |
| B11 | Text from social media is shown as text and can never run as code on the page | Browser |
| B12 | "When" labels read "just now", "n min ago", "n h ago", then the date for older items | Browser |
| B13 | The type filter offers exactly the types present in the data | Browser |

## C. Item detail and status

| ID | Behaviour | Check |
|---|---|---|
| C1 | The detail shows platform, type, sender, post context, text, time received, the classification reason and the matched rule | Browser |
| C2 | "Mark reviewed" saves the status and writes an entry in the item's history | Browser |
| C3 | "Needs follow-up" and "Reopen" save and log the same way | Browser |
| C4 | Marking a flagged item reviewed records the moderation decision "Kept visible" | Browser |
| C5 | Reopening an item clears its moderation decision | Browser |
| C6 | The history lists actions newest first, with who did each | Browser |
| C7 | On a wide screen the top item opens automatically | Browser |
| C8 | A reviewed item still shows its original priority ("Was: Urgent") | Browser |
| C9 | Saving a status sends only workflow fields. The text, sender and priority are never sent | Browser |
| C10 | "Open in Facebook/Instagram/LinkedIn" opens the original post in a new tab. It appears only when the saved link is on that platform's own site | Browser |

## D. Replies

| ID | Behaviour | Check |
|---|---|---|
| D1 | The suggested reply matches the item's kind and greets the sender by first name, or "there" for handles and organisations | Browser |
| D2 | A draft with [bracketed] gaps can't be approved and shows a warning. Removing the gaps allows approval | Browser |
| D3 | "Friendly" and "Brief" switch the draft | Browser |
| D4 | Edits are saved automatically after a short pause | Browser |
| D5 | Approving records who and when, locks the text, says "Not posted" and logs it, and offers "Open in …" beside "Copy reply". Nothing is ever posted | Browser |
| D6 | "Edit again" withdraws approval | Browser |
| D7 | "Copy reply" puts the reply on the clipboard | Browser |
| D8 | "Restore suggestion" brings back the template | Browser |
| D9 | Informational items say no reply is needed, and offer "Draft a thank-you anyway" | Browser |
| D10 | A flagged item awaiting a decision has its reply paused. Spam or abuse gets "No reply recommended" | Browser |
| D11 | An empty reply can't be approved | Browser |

## E. Moderation

| ID | Behaviour | Check |
|---|---|---|
| E1 | The queue lists flagged items awaiting a decision, blurred, with "Show content" | Browser |
| E2 | "Keep visible" marks the item reviewed | Browser |
| E3 | "Hide manually" marks it for follow-up and tells the person to hide it in the platform themselves | Browser |
| E4 | "Escalate" marks it for follow-up | Browser |
| E5 | "Undo decision" returns it to the queue | Browser |
| E6 | "Open in inbox" opens that item with filters cleared | Browser |
| E7 | The moderation count in the sidebar is correct | Browser |

## F. Daily digest

| ID | Behaviour | Check |
|---|---|---|
| F1 | The digest covers only items since the digest time yesterday | Browser |
| F2 | Sections hold the right items: Do first (open urgent, not flagged), Moderation queue, Reply when you can (at most 8, then "plus n more"), Good news (at most 4), By platform, Already handled | Browser |
| F3 | The digest never shows flagged comment text | Browser |
| F4 | "Copy as text" copies a plain-text version | Browser |
| F5 | "Generate digest" saves a copy for the team | Browser |
| F6 | Admins can change the digest time. Members don't see the option | Browser |
| F7 | A new digest time shows everywhere it's mentioned | Browser |
| F8 | At the digest time, an open dashboard shows a notice and marks the Digest tab | Browser |

## G. Spoken catch-up

| ID | Behaviour | Check |
|---|---|---|
| G1 | The script follows the digest, in one-host and two-host versions | Browser |
| G2 | The script never reads links, email addresses, phone numbers or [gaps], and never quotes flagged comments | Browser |
| G3 | A quiet day gives a short "nothing new" script | Browser |
| G4 | The natural voice and the device voice play, pause, skip and restart | Manual |

## H. Connected accounts and help

| ID | Behaviour | Check |
|---|---|---|
| H1 | Each platform shows connected (and by whom), expired, error or not connected | Browser |
| H2 | Admins see connect buttons. Members see "An admin can connect this" | Browser |
| H3 | The "No social accounts connected" banner shows only when nothing is connected | Browser |
| H4 | The "How it works" page describes what works today | Browser |

## I. Reliability

| ID | Behaviour | Check |
|---|---|---|
| I1 | If the inbox can't load, the page says so | Browser |
| I2 | If a change can't be saved, the person is told | Browser |
| I3 | The inbox refreshes every minute, except while someone is typing | Browser |
| I4 | If the open item disappears on refresh, the detail closes cleanly | Browser |
| I5 | The light/dark choice is remembered | Browser |
| I6 | On a narrow screen the detail opens as a sheet and Escape closes it | Browser |

## J. Who can see and change data (live database)

Four kinds of user: not signed in, a signed-in Compass user who isn't on the Streamline team, a team member, and an admin.

| ID | Behaviour | Check |
|---|---|---|
| J1 | Reading any Streamline table: not signed in is refused; non-member sees nothing; member and admin see everything | Database |
| J2 | Members can change an item's status, moderation and kind, and nothing else (not the text, sender or priority) | Database |
| J3 | Members can add only sample items. Only admins can remove them. Real items can't be removed from the browser | Database |
| J4 | Members can save reply drafts. No one can record an approval in someone else's name. Non-members can do neither | Database |
| J5 | Members can add history entries in their own name only. History can't be edited or deleted | Database |
| J6 | No browser user can change connected accounts | Database |
| J7 | Only admins can change the digest time, only in their own name, and only to a valid time | Database |
| J8 | Members can save digests in their own name. Non-members can't | Database |
| J9 | No browser user can change who is on the team | Database |
| J10 | The sync's secret check can't be called from the browser | Database |
| J11 | The sync rejects callers without its secret | Database (live call) |
| J12 | The hourly clean-up removes LinkedIn items older than 48 hours, and nothing else | Database |
| J13 | All three sync schedules exist and are switched on | Database |

## K. Sync

| ID | Behaviour | Check |
|---|---|---|
| K1 | Each keyword rule sets the right priority, reason and kind. Moderation flags take precedence | Sync |
| K3 | Stored items have the right fields, start as "new" and link to the post | Sync |
| K4 | LinkedIn: only comments under 48 hours old; Volta's own comments skipped; replies recognised; correct link; at most 6 LinkedIn requests a run | Sync |
| K5 | A LinkedIn login problem shows as "needs reconnect", and other failures as "error" | Sync |
| K6 | Facebook: Volta's own comments are skipped. A mention whose author is withheld is still imported | Sync |
| K7 | Instagram: Volta's own comments are skipped. Tags are imported | Sync |
| K8 | An item already in the inbox is never duplicated or reset | Sync |
| K9 | An expired Meta login marks Facebook and Instagram "needs reconnect" and leaves LinkedIn alone | Sync |
| K10 | The 15-minute run checks only Facebook and Instagram. The 2-hour run checks only LinkedIn | Sync |
| K11 | A trial run stores nothing | Sync |
| K13 | Without the secret nothing runs. The sync never posts to, replies on or deletes from any platform | Sync |
| K14 | Backfill marks only older items as reviewed | Sync |
| K15 | A real new LinkedIn comment reaches the inbox within 2 hours | Manual |
