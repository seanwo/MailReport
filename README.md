# Mail Report for Chromium Browsers

### Don’t just delete spam. Fight back.

Mail Report turns unwanted emails received in Gmail and Outlook.com (Hotmail) into actionable reports for Spamhaus, Spam.org, and SpamCop. Help expose abusive senders, disrupt spam campaigns, and protect inboxes everywhere.

**Make every spam email count.**

---

<p align="center">
  <br>
  <img src="docs/images/main.screenshot.webp" width="48%" alt="Mail Report review queue with one pending Spamhaus report and optional Spam.org and SpamCop controls">
  <img src="docs/images/settings.screenshot.webp" width="48%" alt="Mail Report settings with separate API key controls, checks, and terms for Spamhaus and Spam.org">
</p>

| Service | What it does | API keys required |
| --- | --- | --- |
| Spamhaus | Helps identify spam campaigns and improve email filtering. | Spamhaus |
| Spam.org (optional) | Files trackable abuse complaints for messages you select. | Spamhaus and Spam.org |
| [SpamCop](#spamcop-optional) (optional) | Opens a form for you to review and submit on SpamCop’s website. | None |

## Install

Mail Report requires a desktop browser based on Chromium 116 or later with Manifest V3 support. It has been tested in Brave. The other browsers listed below are unverified.

1. Download the Mail Report ZIP from the [latest release](https://github.com/seanwo/MailReport/releases/latest) and extract it to a permanent folder.
2. Open your browser’s extensions page using the address below.
3. Enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`. If you cloned the repository, select its `extension` folder.
4. Pin Mail Report to the toolbar.

| Browser | Extensions page |
| --- | --- |
| Brave | `brave://extensions` |
| Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` |
| Vivaldi | `vivaldi://extensions` |
| Opera | `opera://extensions` |

## Add messages

You can add and review messages without an API key. Keep the review window open to build your queue. Use the complete original message source, including the headers and body. The limit is 150,000 bytes (150 KB) per message.

### Capture from webmail

Open the email and display the original message source.

- **Gmail** — Choose **⋮ → Show original** and stay on the new tab.
- **Outlook.com (Hotmail)** — Choose **⋯ → View → View message source**.

Click the **Mail Report toolbar icon** for each message. This grants temporary access to the tab. If no source is detected, the icon simply opens or focuses the review window.

If Mail Report already has access to the tab, you can also click **Capture**. It checks the active tab in the last normal browser window you used.

### Paste or import

- **Paste source** — Copy the original message source, click **Paste source**, then right-click in the box and choose **Paste**. You can also press ⌘V or Ctrl+V directly in the review window.
- **Import .eml** — Click **Import .eml**, then **Choose files**, to select one or more UTF-8 .eml files, or drag them into the review window.

For instructions specific to Gmail or Outlook.com, click the information icon beside any of these controls and choose **View webmail instructions**.

### Feedback and duplicates

**Message added** highlights a new card in green. **Already added** highlights the existing card in blue. Mail Report recognizes duplicates even when copying changes line endings or header spacing. It keeps the first original and its reporting status.

Both highlights last three seconds. Click **×** to dismiss a timed notice early. If a multi-file import includes invalid files, the summary stays until you dismiss it or another notice replaces it.

## Report spam

Review each message before sharing it. The full original can contain private addresses, links, and attachments.

Reporting spam contributes to abuse prevention and threat intelligence. It does not guarantee that a sender will be blocked, that a provider will take action, or that similar messages will stop arriving.

### Set up reporting

Open **Settings** or click **Review Settings** to finish setup, even with an empty queue.

- **Spamhaus** — Get a [Spamhaus API key](https://auth.spamhaus.org/account) and review the [Spamhaus terms](https://submit.spamhaus.org/terms-conditions/).
- **Spam.org (optional)** — Get a [Spam.org API key](https://www.spam.org/api) and review the [terms](https://spam.org/tos) and [privacy policy](https://www.spam.org/privacy).

For each service you configure, enter its API key, click **Save & Check Key**, and check the terms box if you agree. A failed or inconclusive check leaves your previous API key in place. To recheck the current API key, leave the field blank and click **Check API**.

**Remember on this device** moves the current API key immediately, even if you’ve typed a replacement. It doesn’t run another check. Terms preferences save independently. **Done** returns to the queue and discards unsaved API key edits.

### Submit to Spamhaus and optionally Spam.org

1. Review the queue. Spamhaus receives each new report with the reason “I received this unsolicited email and suspect it is spam.”
2. Select **Also submit to Spam.org** only for messages you never subscribed to. The reason is always **Not Subscribed**. This option starts unchecked and requires both services to be configured and a message of at least 100 bytes. Spam.org may share the original with the sender and make the subject public.
3. Click **Submit Reports**. Review the destinations, reasons, and retry counts, then click **Confirm Submission**. If all work is blocked, **Review Settings** takes you to the affected service.
4. Keep the review window open. Progress shows your position in the eligible batch. Messages added after the confirmation opens wait for the next batch.

Spam.org receives a selected message only after Spamhaus accepts it or reports a duplicate. At that point the checkbox becomes a status and the choice is locked. If Spamhaus rejects the message, you can still change the choice.

### Results and retries

The summary covers the whole queue, including new arrivals. Each card keeps its result. **Submitted** means every selected service accepted the report or recognized a duplicate.

If a service pauses, other eligible work continues. Check the [Spamhaus Dashboard](https://submit.spamhaus.org/dashboard/) or [Spam.org My Complaints](https://www.spam.org/complaints?f=mine) before retrying uncertain deliveries.

Losing a required API key, consent, or access clears unlocked Spam.org choices. Outstanding Spam.org steps appear as **paused** in the summary and stay under **Pending** or **Failed** in the queue. Restore access in **Settings** and click **Done**.

Click **Submit Reports** again to confirm retries alongside new messages. Completed destinations are skipped. Closing the review window clears all pending work and retries.

### SpamCop (optional)

Click **Prepare SpamCop** on a message. Sign in to SpamCop if needed. Review the prefilled source, click **Process Spam**, and check the recipients before sending.

Mail Report prepares messages up to 50,000 characters for SpamCop, subject to any smaller limit imposed by the form. Larger messages may still be eligible for Spamhaus and Spam.org.

**Reporting only to SpamCop?** Preparing a report leaves the message in the queue. Remove it before sending a Spamhaus batch.

## Privacy & Security

Mail Report runs locally in your browser. It contains no analytics, advertising, or telemetry and uses no intermediary server.

### Data storage

- **API keys** — By default, each key stays in memory for the current browser session. **Remember on this device** saves it locally using AES-256-GCM encryption. The encryption key resides in the same browser profile, so use this option only on a trusted computer. **Forget Key** removes the key for that service. If an interrupted move leaves storage in an uncertain state, use **Forget Key** and enter the key again.
- **Preferences** — Mail Report saves each service’s terms acceptance separately in your browser profile.
- **Messages** — The review queue stays in memory. Closing the review window clears the queue. A message already copied into a SpamCop tab remains there.

### Data sharing

- **Spamhaus** — For each message being submitted to Spamhaus, Mail Report sends the complete original email and fixed reporting reason directly to Spamhaus over HTTPS. Previously accepted messages are not resent to Spamhaus when completing Spam.org submissions. It uses your API key for authentication. Spamhaus key checks request the list of reporting categories without sending email content.
- **Spam.org** — Only selected complaints send the full original and fixed reason to Spam.org over HTTPS. Complaint recipients may see the original, potentially including the sender. The subject may become public. Spam.org key checks send your key with an empty request body and no email. Mail Report infers likely access from a specific error response. This is an unofficial check and may stop working if the API changes.
- **SpamCop** — **Prepare SpamCop** places the complete message in SpamCop’s web form. The page can access it as soon as the form is filled. You decide whether to process the message and send reports.

### Browser permissions

Mail Report requests access to all four reporting sites at installation. Spam.org and SpamCop remain optional to use. Mail Report requests no ongoing access to Gmail or Outlook.

| Permission | Purpose |
| --- | --- |
| `activeTab` | Temporarily access the current tab when you click the extension icon. |
| `scripting` | Capture message source and prefill SpamCop forms. |
| `storage` | Manage session keys and preferences. |
| `submit.spamhaus.org` | Check API access and submit reports. |
| `api.spam.org` | Check the Spam.org key and submit selected complaints. |
| `www.spamcop.net` and `members.spamcop.net` | Prefill SpamCop forms. |

Mail Report does not monitor your inbox in the background, request your mailbox password, or modify your messages.

## License

> Mail Report was built to solve a personal problem and is shared freely with the community. You're welcome to use, modify, and share it. The only reason for the commercial restriction is to prevent others from selling something I intended to give away for free.

Mail Report is available under the [MIT License](https://opensource.org/license/mit) with the [Commons Clause v1.0](https://commonsclause.com/). You need separate permission to sell Mail Report or offer a paid product or service whose value comes entirely or substantially from its functionality.

See [LICENSE](LICENSE) for the full terms.

Copyright © 2026 Sean Wohlgemuth
