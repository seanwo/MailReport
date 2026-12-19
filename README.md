# Mail Report for Chromium Browsers

Capture and review spam from Gmail or Outlook.com (Hotmail), then report it to Spamhaus, SpamCop or both. Mail Report leaves your mailbox unchanged.

<p align="center">
  <img src="docs/images/main.screenshot.webp" width="420" alt="Mail Report with one pending message, a Prepare SpamCop button and a button to send one report to Spamhaus">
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

Open an email, then follow the steps for your provider.

- **Gmail** — Choose **⋮ → Show original**, then click the Mail Report icon in the new tab.
- **Outlook.com / Hotmail** — Choose **⋯ → View → View message source**, then click the Mail Report icon with the source open.

You can also use **Paste source** or **Import .eml files** to add complete messages up to 150 KB each. Keep the Mail Report window open to add more messages to the same queue.

## Report spam

Review each message before sharing it. The full original can contain private addresses, links and attachments.

### Spamhaus

1. Add your [Spamhaus API key](https://auth.spamhaus.org/account) in settings and accept the [Spamhaus terms](https://submit.spamhaus.org/terms-conditions/) if you agree.
2. Review the reason for the batch, click the **Send** button and confirm.
3. Check your [Spamhaus dashboard](https://submit.spamhaus.org/dashboard/) for submission history.

The next batch includes pending and failed reports. Mail Report skips messages already submitted in the current queue.

<details>
<summary>View settings screenshot</summary>

<p align="center">
  <img src="docs/images/settings.screenshot.webp" width="420" alt="Spamhaus API key settings showing Remember on this device, Forget key, Check API and the terms checkbox">
</p>

</details>

### SpamCop

Click **Prepare SpamCop** on a message. Allow site access when prompted and sign in to SpamCop if needed. Review the prefilled source, click **Process Spam** and check the recipients before sending. You can use SpamCop without a Spamhaus API key.

**Reporting only to SpamCop?** Preparing a report leaves the message in the queue. Remove it before sending a Spamhaus batch.

## Privacy & Security

Mail Report runs locally in your browser. It contains no analytics, advertising or telemetry and uses no intermediary server.

### Data storage

- **API key** — By default, the key stays in memory for the current browser session. **Remember on this device** saves it locally using AES-256-GCM encryption. The encryption key resides in the same browser profile, so use this option only on a trusted computer. **Forget key** removes the stored API key.
- **Preferences** — Mail Report saves your Spamhaus terms acceptance in your browser profile.
- **Messages** — The review queue stays in memory. Closing the Mail Report window clears the queue. A message already copied into a SpamCop tab remains there.

### Data sharing

- **Spamhaus** — When you confirm a batch, Mail Report sends each complete original email and your reporting reason directly to Spamhaus over HTTPS. It uses your API key for authentication. **Check API** sends no email content.
- **SpamCop** — **Prepare SpamCop** places the complete message in SpamCop’s web form. The page can access it as soon as the form is filled. You decide whether to process the message and send reports.

### Browser permissions

| Permission | Purpose |
| --- | --- |
| `activeTab` | Access the current tab when you click the extension icon. |
| `scripting` | Capture message source and prefill SpamCop forms. |
| `storage` | Manage the session key and preferences. |
| `submit.spamhaus.org` | Check API access and submit reports. |
| `www.spamcop.net` and `members.spamcop.net` | Optional access to prefill SpamCop forms. |

Mail Report does not monitor your inbox in the background, request your mailbox password or modify your messages.

## License

> Mail Report was built to solve a personal problem and is shared freely with the community. You're welcome to use, modify and share it. The only reason for the commercial restriction is to prevent others from selling something I intended to give away for free.

Mail Report is available under the [MIT License](https://opensource.org/license/mit) with the [Commons Clause v1.0](https://commonsclause.com/). You need separate permission to sell Mail Report or offer a paid product or service whose value comes entirely or substantially from its functionality.

See [LICENSE](LICENSE) for the full terms.

Copyright © 2026 Sean Wohlgemuth
