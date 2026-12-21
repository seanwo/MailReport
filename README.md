# Mail Report for Chromium Browsers

Capture and review spam from Gmail or Outlook.com (Hotmail), then report it to Spamhaus. You can include Spam.org on individual messages or prepare a separate report for SpamCop. Mail Report leaves your mailbox unchanged.

<p align="center">
  <img src="docs/images/main.screenshot.webp" width="48%" alt="Mail Report review queue with one pending Spamhaus report and optional Spam.org and SpamCop controls">
  <img src="docs/images/settings.screenshot.webp" width="48%" alt="Mail Report settings with separate API key controls, checks and terms for Spamhaus and Spam.org">
</p>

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

Keep the window open to build a queue. You can also use **Paste source**, paste directly with ⌘V or Ctrl+V, or **Import .eml** files by choosing or dropping them. The limit is 150 KB per message. Click an information icon beside these controls and choose **View webmail instructions** for provider-specific steps.

**Message added** highlights a new card in green. **Already added** scrolls to the existing card and highlights it in blue. Both banners and highlights disappear after three seconds. Mail Report recognizes duplicates across different line endings and folded header indentation. When comparing Capture with Paste, it also treats a nonbreaking space as a regular space. The first original and its status stay unchanged. When you import several files, the banner summarizes additions, skipped duplicates and invalid files.

## Report spam

Review each message before sharing it. The full original can contain private addresses, links and attachments.

Reporting spam contributes to abuse prevention and threat intelligence. It does not guarantee that a sender will be blocked, that a provider will take action or that similar messages will stop arriving.

### Spamhaus

1. In **Settings**, enter your [Spamhaus API key](https://auth.spamhaus.org/account) and click **Save & Check Key**. Review and accept the [Spamhaus terms](https://submit.spamhaus.org/terms-conditions/) if you agree.
2. Click **Submit Reports** and review the destinations and reasons before clicking **Confirm Submission**. The fixed Spamhaus reason is “I received this unsolicited email and suspect it is spam.”
3. Check the [Spamhaus Dashboard](https://submit.spamhaus.org/dashboard/) for submission history.

**Save & Check Key** checks a new key before saving it. If the check fails or is inconclusive, your previous key stays in place. Leave the field blank and click **Check API** to recheck the current key. Spamhaus-only reports work without Spam.org.

**Remember on this device** immediately changes where the current key is stored, even if you’ve typed a replacement. This doesn’t run another API check. Terms preferences save independently. **Done** returns to the queue and discards any unsaved key edits.

**Submit Reports** includes new messages and retries failed reports. If settings block the entire batch, click **Review Settings** to see what needs attention. The confirmation shows new submissions and retries for each service. Messages added during confirmation or sending wait for the next batch. Successful submissions are skipped while their cards remain in the queue. If delivery was uncertain, check **Spamhaus Dashboard** or **Spam.org My Complaints** for the affected service before retrying.

Progress shows the current message’s position in the eligible batch. For example, 3 of 5 shows 60%. Keep the window open until the results appear. If a service becomes unavailable, Mail Report skips blocked messages without waiting and continues any work that can still proceed.

The final summary covers the entire queue, including earlier submissions and new arrivals. **Submitted** means all selected API services accepted the message or marked it as already reported. The summary counts Spam.org reports waiting for settings as **paused**. The queue counters keep those messages under **Pending** or **Failed** so you can find them.

### Spam.org (optional)

1. In **Settings**, enter your [Spam.org API key](https://www.spam.org/api) and click **Save & Check Key**. Review the [terms](https://spam.org/tos) and [privacy policy](https://www.spam.org/privacy). Select the acceptance checkbox if you agree.
2. Check **Also submit to Spam.org** on each eligible message you want to share. This starts unchecked. Both keys and terms are required. Spam.org requires at least 100 bytes.
3. Confirm the batch. Spam.org receives each selected original only after Spamhaus accepts it or reports a duplicate. The Spam.org reason is always **Not Subscribed**. Select only messages that fit that reason.
4. Open **Dashboard → Spam.org My Complaints** to [review your complaints](https://www.spam.org/complaints?f=mine).

If Spamhaus rejects a message, you can still change your Spam.org choice. Once Spamhaus accepts the message or recognizes a duplicate, the checkbox becomes a status showing the outcome or **Not selected**.

Removing the Spam.org key clears uncommitted choices and pauses outstanding Spam.org retries. Restore access in **Settings**, click **Done**, then **Submit Reports** and review the confirmation. You can retry Spam.org alongside new messages. Mail Report skips completed destinations. Closing the review window clears all retries.

### SpamCop (optional)

Click **Prepare SpamCop** on a message. Sign in to SpamCop if needed. Review the prefilled source, click **Process Spam** and check the recipients before sending. You can use SpamCop without a Spamhaus API key.

Mail Report prepares messages up to 50,000 characters for SpamCop, subject to any smaller limit imposed by the form. Larger messages may still be eligible for Spamhaus and Spam.org.

**Reporting only to SpamCop?** Preparing a report leaves the message in the queue. Remove it before sending a Spamhaus batch.

## Privacy & Security

Mail Report runs locally in your browser. It contains no analytics, advertising or telemetry and uses no intermediary server.

### Data storage

- **API keys** — By default, each key stays in memory for the current browser session. **Remember on this device** saves it locally using AES-256-GCM encryption. The encryption key resides in the same browser profile, so use this option only on a trusted computer. **Forget Key** removes the key for that service.
- **Preferences** — Mail Report saves each service’s terms acceptance separately in your browser profile.
- **Messages** — The review queue stays in memory. Closing the Mail Report window clears the queue. A message already copied into a SpamCop tab remains there.

### Data sharing

- **Spamhaus** — For each message being submitted to Spamhaus, Mail Report sends the complete original email and fixed reporting reason directly to Spamhaus over HTTPS. Previously accepted messages are not resent to Spamhaus when completing Spam.org submissions. It uses your API key for authentication. Neither key check sends email content.
- **Spam.org** — Only selected complaints send the full original and fixed reason to Spam.org over HTTPS. Complaint recipients may see the original, potentially including the sender. The subject may become public. Both key checks send your key with an empty request and no email. Mail Report infers likely access from a specific error response. This is an unofficial check and may stop working if the API changes.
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
