# Mail Report for Chromium Browsers

Capture and review spam from Gmail or Outlook.com (Hotmail), then report it to Spamhaus. You can include Spam.org on individual messages or prepare a separate report for SpamCop. Mail Report leaves your mailbox unchanged.

<p align="center">
  <img src="docs/images/main.screenshot.webp" width="48%" alt="Mail Report review queue with one pending Spamhaus report and optional Spam.org and SpamCop controls">
  <img src="docs/images/settings.screenshot.webp" width="48%" alt="Mail Report settings with separate API key controls, checks and terms for Spamhaus and Spam.org">
</p>

> These instructions describe the current source. The [v1.2.2 release](https://github.com/seanwo/MailReport/releases/tag/v1.2.2) and screenshots show earlier controls, including **Use key** and **Send to Spamhaus**.

## Install

Mail Report requires a desktop browser based on Chromium 116 or later with Manifest V3 support. It has been tested in Brave. The other browsers listed below are unverified.

1. Download the Mail Report ZIP from the [latest release](https://github.com/seanwo/MailReport/releases/latest) and extract it to a permanent folder.
2. Open your browser’s extensions page using the address below.
3. Enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. If you cloned the repository, select its `extension` folder.
4. Pin Mail Report to the toolbar.

| Browser | Extensions page |
| --- | --- |
| Brave | `brave://extensions` |
| Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` |
| Vivaldi | `vivaldi://extensions` |
| Opera | `opera://extensions` |

## Add messages

Open an email and leave the original source visible.

- **Gmail** — Choose **⋮ → Show original** and stay on the new tab.
- **Outlook.com (Hotmail)** — Choose **⋯ → View → View message source**.

Click the **Mail Report toolbar icon** for each original. This grants temporary access to the tab. If Mail Report already has access, you can also click **Capture** in the review window. It checks the active tab of the last normal browser window you used.

Keep the window open to build a queue. Use **Paste source** or paste directly with ⌘V or Ctrl+V. To add UTF-8 files, choose **Import .eml** and select or drop them. The limit is 150,000 bytes (150 KB) per message. Click an information icon beside these controls and choose **View webmail instructions** for provider-specific steps.

**Message added** highlights a new card in green. **Already added** scrolls to the existing card and highlights it in blue. Both banners and highlights disappear after three seconds. Mail Report recognizes duplicates across different line endings and folded header indentation. When comparing Capture with Paste, it also treats a nonbreaking space as a regular space. The first original and its status stay unchanged. When you import several files, the banner summarizes additions, skipped duplicates and invalid files.

## Report spam

Review each message before sharing it. The full original can contain private addresses, links and attachments.

Reporting spam contributes to abuse prevention and threat intelligence. It does not guarantee that a sender will be blocked, that a provider will take action or that similar messages will stop arriving.

### Set up reporting

Open **Settings** and configure the services you want to use.

- **Spamhaus** requires a [Spamhaus API key](https://auth.spamhaus.org/account) and acceptance of the [Spamhaus terms](https://submit.spamhaus.org/terms-conditions/). This is all you need for Spamhaus-only reports.
- **Spam.org (optional)** also requires its own [API key](https://www.spam.org/api). Review its [terms](https://spam.org/tos) and [privacy policy](https://www.spam.org/privacy) before accepting.
- **SpamCop (optional)** works independently without either API key. See [SpamCop](#spamcop-optional) below.

For each API service, enter the key, click **Save & Check Key** and check the terms box if you agree. A failed or inconclusive check leaves your previous key in place. To recheck the current key, leave the field blank and click **Check API**.

**Remember on this device** moves the current key immediately, even if you’ve typed a replacement. It doesn’t run another check. Terms preferences save independently. **Done** returns to the queue and discards unsaved key edits.

### Submit to Spamhaus and optionally Spam.org

1. Review the queue. Spamhaus receives each new report with the reason “I received this unsolicited email and suspect it is spam.”
2. Select **Also submit to Spam.org** only for messages you never subscribed to. The reason is always **Not Subscribed**. This option starts unchecked and requires both services to be configured and a message of at least 100 bytes. Spam.org may share the original with the sender and make the subject public.
3. Click **Submit Reports**. Review the destinations, reasons and retry counts, then click **Confirm Submission**. If all work is blocked, **Review Settings** takes you to the affected service.
4. Keep the window open. Progress shows your position in the eligible batch. Messages added after the confirmation opens wait for the next batch.

Spam.org receives a selected message only after Spamhaus accepts it or reports a duplicate. At that point the checkbox becomes a status and the choice is locked. If Spamhaus rejects the message, you can still change the choice.

### Results and retries

The summary covers the whole queue, including new arrivals. **Submitted** means every selected service accepted the report or recognized a duplicate. If a service pauses, other eligible work continues. Check the [Spamhaus Dashboard](https://submit.spamhaus.org/dashboard/) or [Spam.org My Complaints](https://www.spam.org/complaints?f=mine) before retrying uncertain deliveries.

Losing a required key, consent or access clears unlocked Spam.org choices. Outstanding Spam.org steps appear as **paused** in the summary and stay under **Pending** or **Failed** in the queue. Restore access in **Settings** and click **Done**.

Click **Submit Reports** again to confirm retries alongside new messages. Completed destinations are skipped. Closing the window clears all pending work and retries.

### SpamCop (optional)

Click **Prepare SpamCop** on a message. Sign in to SpamCop if needed. Review the prefilled source, click **Process Spam** and check the recipients before sending. You can use SpamCop without a Spamhaus API key.

Mail Report prepares messages up to 50,000 characters for SpamCop, subject to any smaller limit imposed by the form. Larger messages may still be eligible for Spamhaus and Spam.org.

**Reporting only to SpamCop?** Preparing a report leaves the message in the queue. Remove it before sending a Spamhaus batch.

## Privacy & Security

Mail Report runs locally in your browser. It contains no analytics, advertising or telemetry and uses no intermediary server.

### Data storage

- **API keys** — By default, each key stays in memory for the current browser session. **Remember on this device** saves it locally using AES-256-GCM encryption. The encryption key resides in the same browser profile, so use this option only on a trusted computer. **Forget Key** removes the key for that service. If an interrupted move leaves storage in an uncertain state, use **Forget Key** and enter the key again.
- **Preferences** — Mail Report saves each service’s terms acceptance separately in your browser profile.
- **Messages** — The review queue stays in memory. Closing the Mail Report window clears the queue. A message already copied into a SpamCop tab remains there.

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

Mail Report does not monitor your inbox in the background, request your mailbox password or modify your messages.

## License

> Mail Report was built to solve a personal problem and is shared freely with the community. You're welcome to use, modify and share it. The only reason for the commercial restriction is to prevent others from selling something I intended to give away for free.

Mail Report is available under the [MIT License](https://opensource.org/license/mit) with the [Commons Clause v1.0](https://commonsclause.com/). You need separate permission to sell Mail Report or offer a paid product or service whose value comes entirely or substantially from its functionality.

See [LICENSE](LICENSE) for the full terms.

Copyright © 2026 Sean Wohlgemuth
