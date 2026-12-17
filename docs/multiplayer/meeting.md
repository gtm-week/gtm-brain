# Prepare a second request and review a proposal

Nina Hill at Ridge Works asks, “Can we review how a new region gets a dedicated owner?” Give Casey the preparation and let Jo review the draft. Nolan’s callback and outstanding feedback stay on Northwind Studio.

Start the [local demo](../../apps/multiplayer/README.md) with the initial clock on 14 December 2026. From `apps/multiplayer`, run `npm run demo -- --open=fern` for Casey. In a second terminal, run `npm run demo -- --dashboard=fern` for Jo and open the **Company** link. Nina’s request is outside the linked project.

**Calls** already has a transcript of an earlier conversation with Nina on 11 December. That recording belongs to the earlier call.

## Follow Nina’s request

1. As Jo Chen, open **Inbound**, select **Nina Hill** and choose **Assign owner**. Select **Casey Reed** and save. This changes who prepares the meeting. Deal ownership and CRM tasks stay unchanged.
2. As Casey, open Nina’s request in **Operating Day** or **Inbound**. Choose **Record booking** and enter 14 December 2026 at 13:15 in Europe/Vienna. For the fictional evidence, enter “Nina confirmed 13:15 in writing.” This is a team report. The app sends no invitation.
3. Choose **Prepare call**. Enter “Who accepts the first inquiry in each new region?” Save and check **Meeting status**. It should still say **Attendance unconfirmed**.
4. Advance the demo clock past the meeting. From `apps/multiplayer`, run `npm run demo -- --clock=2026-12-14T15:00:00Z`. This changes the time in both fictional companies.
5. As Casey, choose **Save notes**, confirm the buyer attended and enter “Nina asked for a short pilot.” Save. Expect **No transcript linked**. Casey’s report supplies the evidence. The earlier recording stays separate.
6. Choose **Save proposal draft** and enter “One region, two weeks. Review unanswered inquiries.” Jo can see the draft in **Inbound** and **Revenue health**.
7. As Jo, open the proposal and choose **Mark reviewed**. Casey should see **Reviewed internally** and Jo’s name. Delivery and the CRM update remain unverified. Editing this draft reopens review.

## Try a missed call

As Casey, open Omar Wells in **Inbound**. Record a confirmed booking for 14 December at 14:30 Europe/Vienna with the evidence “Omar confirmed by email.” After that time, choose **Report missed call** and enter “Omar did not join.”

Both people see **Missed call**. Casey keeps the request. Notes and proposals stay unavailable. Use **Reschedule** only when a later time is confirmed. The new booking needs fresh preparation, and **History** keeps the missed call and Casey’s words.

If a response is lost, retry the same save before leaving the form. If the record changed, check the latest owner and history before reopening the form. A former owner cannot edit the preparation or replay a booking after reassignment. Engineers with preparation access can reassign work and review drafts.

## What this checks

The [browser exercise](../../apps/multiplayer/test/browser/recovery.mjs) creates another request so it can repeat the workflow, lose a booking response and check both sessions. With the demo prerequisites installed, run `node --import tsx --test test/meeting.test.ts` from `apps/multiplayer` for the [service checks](../../apps/multiplayer/test/meeting.test.ts). They start a disposable PostgreSQL cluster and cover permission changes, late events, missed calls, migration replay and review after a draft changes.

The [calendar and recorder fixtures](../../apps/multiplayer/lib/operations.ts) use a separate occurrence ID for each appointment. They run in component tests only. A host, time or status change holds an existing transcript for review. The previous recording stays out of the replacement brief. [Migration 005](../../apps/multiplayer/migrations/005.sql) applies this rule to older bookings and preserves their history. Revoking retention removes the archived text.

The test recorder distinguishes a missing recording, a partial import, a failed stream, an unavailable provider and a recording spanning calls. Ambiguous recordings require reconciliation outside the demo. Matching recordings to off-calendar calls, reconciling provider tasks, automatic reminders and live calendar, transcript and model connections remain unverified. The questions in the brief work without a model.
