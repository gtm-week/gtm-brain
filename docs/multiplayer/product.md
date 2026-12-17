# Pick up the right work

[Start the demo](demo.md) and open Fern & Co as Casey Reed. The rep uses the browser. Jo Chen can be away from Codex. Both sessions use fictional records.

## Hand off a call

![The rep checks the sent introductions, records an attempt and then a conversation and retries the lost response. Friday shows one callback.](recordings/handoff.gif)

1. In **Operating Day**, find **Call Nolan about the introductions**. Casey owns the call. Jo owns the deal. Follow **Three introductions sent**. The receipt cannot tell you whether the recipients replied. The phone number is missing. **Back** returns to the day.
2. Select **Snooze 1h** on another eligible item. Open **snoozed** and check **Undo snooze**. Jo's view is unchanged.
3. Return to **open** and choose **Log outcome** on Nolan’s call. Choose **Attempted** and enter “No answer. Left no message.” Set the time to 08:36 on 14 December 2026 in Europe/Vienna. Save. The call stays open.
4. Choose **Log outcome** again. Select **Reached · callback**. Set **Call occurred** to 08:52 on the same day. Set **Callback due** to Friday 18 December at 10:00 in Europe/Vienna. Enter “Reached Nolan. He was presenting and requested a call Friday at 10. Feedback is still open.” Save.
5. Use **Choose day** to select Friday. Casey has one **Call back for introduction feedback**. Collecting feedback and verifying CRM completion are separate tasks. If Nolan never asked for a callback, use **Reached · no callback** and leave those other tasks open.

The recording deliberately drops the first response after the service commits. **Retry save** resends the same request. During an ordinary run you should see confirmation immediately. If the record changed, check the current owner and revision before saving again. A comment adds context. **Correct** changes the shared claim and keeps the previous wording in history.

As Jo, run `npm run demo -- --query=fern` from `apps/multiplayer`. In the company folder or its Launch project, ask “What happened with Nolan and what remains open?” Expect the exact report, actor, time, linked work, owner, callback and outstanding checks. A local note about Nolan is unnecessary. The command calls the plugin directly. The optional [host test](../../apps/multiplayer/README.md#check-codex) exercises Codex separately.

## Review a campaign

![Jo filters Harbor to 9 failures, opens entry 54, checks the source row and rule version and returns with the filter intact.](recordings/investigation.gif)

1. In **Campaigns**, open the **72 entries** for Harbor. Reconcile 53 completed, 9 failed, eight excluded and two stopped. Repeated completion leaves one review and zero enrollments.
2. Filter to **failed**. In entry 54 select **Inspect run**. **Harbor enrichment** checked the workbook but could not verify the domain. Open **Clay · Harbor prospects · row 54**. Receipt 54 proves transfer. It does not resolve the score conflict between Clay’s 62 and the CRM’s 85.
3. Choose **Back**, then **Open definition**. Version 3 requires a verified domain. Follow **Back** twice. The filter still shows 9 entries and focus returns to entry 54. Verify the domain before retrying.
4. Compare **Autumn operators**. It has no linked run. Check **Team review** and **Runs** for the older November failure, a future start, a missed start and unknown scheduler coverage. An absent run alone cannot prove a missed start.
5. In **Runs**, search for **December qualification**. The execution succeeded. The linked report shows five people qualified, two drafts, zero enrollments and zero sends. Jo still has to review the drafts for Liv and Val.
6. In **Accounts**, open **Sources** and find the interrupted refresh. Earlier results still have dates. Use **Filters** to compare missing fields with withheld matches. An unmatched row cannot supply a score, even if some fields look right.

These are captioned captures of the browser and local dashboard in the [automated walkthrough](../../apps/multiplayer/test/browser/hand-off.mjs). [Reproduce the recordings](../../apps/multiplayer/README.md#record-the-walkthrough). No live customer or provider participated.

Next, [prepare Nina’s meeting](meeting.md) or [inspect the evidence rules](workflows.md#what-closes-a-loop).
