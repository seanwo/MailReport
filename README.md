# Mail Report for Chromium Browsers

**Don’t just delete spam. Fight back.**

Mail Report turns unwanted emails received in Gmail and Outlook.com (Hotmail) into actionable reports for Spamhaus, Spam.org, and SpamCop. Help expose abusive senders, disrupt spam campaigns, and protect inboxes everywhere.

**Make every spam email count.**

## How it works

Capture, paste, or import suspicious emails, review them, and submit reports to your chosen services.

<p align="center">
  <img src="docs/images/main.screenshot.webp" width="48%" alt="Mail Report review queue with one pending Spamhaus report and optional Spam.org and SpamCop controls">
  <img src="docs/images/settings.screenshot.webp" width="48%" alt="Mail Report settings with separate API key controls, checks, and terms for Spamhaus and Spam.org">
</p>

| Service | What it does |
| --- | --- |
| [Spamhaus](#spamhaus) | Helps identify spam campaigns and improve email filtering. |
| [Spam.org](#spamorg-optional) (optional) | Files trackable abuse complaints for messages you select. |
| [SpamCop](#spamcop-optional) (optional) | Opens a form for you to review and submit on SpamCop’s website. |

## Install

Mail Report requires a desktop browser based on Chromium 116 or later with Manifest V3 support. It has been tested in Brave. The other browsers listed below are unverified.

1. Download the **MailReport ZIP** from the [latest release](https://github.com/seanwo/MailReport/releases/latest) and extract it to a permanent folder.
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

## Set up reporting

To get started, you only need a Spamhaus account and API key. Spam.org and SpamCop are optional.

- **Spamhaus** — [Create an account](https://auth.spamhaus.org/), [get your API key](https://auth.spamhaus.org/account), and review the [terms](https://submit.spamhaus.org/terms-conditions/).
- **Spam.org (optional)** — [Create an account](https://spam.org/register), [get your API key](https://www.spam.org/api), and review the [terms](https://spam.org/tos) and [privacy policy](https://www.spam.org/privacy).
- **SpamCop (optional)** — [Create an account](https://members.spamcop.net/anonsignup.shtml). When signing in, choose how long you want to stay logged in to avoid repeated sign-ins. No API key or setup in Mail Report is required.

1. Click the **Mail Report toolbar icon** and open **Settings** or click **Review Settings**.
2. Enter your Spamhaus API key and click **Save & Check Key**.
3. Accept the terms if you agree.
4. On a trusted computer, you can select **Remember on this device** to keep the key between browser sessions.
5. If you’re using Spam.org, repeat steps 2–4 with your Spam.org key. Click **Done** to return to the queue.

## Add messages

Add one or more messages using **Capture**, **Paste source**, or **Import .eml**. Each message must include the complete original headers and body and be no larger than 150 KB. Closing the review window clears the queue.

### Capture from webmail

Open the email and display the original message source.

- **Gmail** — Choose **⋮ → Show original** and stay on the new tab.
- **Outlook.com (Hotmail)** — Choose **⋯ → View → View message source**.

Click the **Mail Report toolbar icon** for each original to grant temporary access and add it to the queue. If Mail Report already has access, you can also click **Capture** with the source tab active.

If **Capture** cannot find the message source, use **Paste source** or **Import .eml** instead.

### Paste or import

- **Paste source** — Copy the original source, click **Paste source**, and paste it into the box. You can also press <kbd>⌘</kbd> + <kbd>V</kbd> or <kbd>Ctrl</kbd> + <kbd>V</kbd> directly in the review window.
- **Import .eml** — Click **Import .eml** → **Choose files** or drag one or more UTF-8 .eml files into the review window.

For instructions specific to Gmail or Outlook.com, click the information icon beside any of these controls and choose **View webmail instructions**.

## Report spam

> **Important:** Reports include the complete original email, which may contain personal information and attachments. Review each message before submitting. Skip sensitive mail.

Reporting spam does not guarantee that the sender will be blocked or that similar messages will stop arriving.

**Before submitting**, select **Also submit to Spam.org** only for messages you never subscribed to. For SpamCop-only reports, prepare the message, then remove it from the queue before submitting the batch.

### Spamhaus

Click **Submit Reports**, check the destinations and reasons, then click **Confirm Submission**. Keep the review window open until submission finishes.

Each report includes the reason “I received this unsolicited email and suspect it is spam.”

To view your reports, select **Dashboard → [Spamhaus Dashboard](https://submit.spamhaus.org/dashboard/)**.

### Spam.org (optional)

Select **Also submit to Spam.org** before clicking **Submit Reports**. Each complaint uses the reason **Not Subscribed**.

Spam.org may share the original with the sender and make the subject public. Both Spamhaus and Spam.org must be configured, and the message must be at least 100 bytes.

To view your complaints, select **Dashboard → [Spam.org My Complaints](https://www.spam.org/complaints?f=mine)**.

### SpamCop (optional)

Use SpamCop for unsolicited bulk email. Click **Prepare SpamCop** to open SpamCop’s website. Sign in if needed, review the prefilled message, click **Process Spam**, and check the recipients before sending.

Mail Report prepares messages up to 50,000 characters for SpamCop, subject to any smaller limit imposed by the form. Larger messages may still be eligible for Spamhaus and Spam.org.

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
