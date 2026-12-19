# Mail Report for Chromium Browsers

Capture spam from Gmail or Hotmail / Outlook.com and report it to Spamhaus, SpamCop, or both. Mail Report leaves your mailbox unchanged.

## Install

Mail Report is designed for desktop browsers based on Chromium 116 or later that support Manifest V3. It has been tested in Brave. The other browsers listed below are unverified.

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

Open the full message source, then click the mint envelope in that tab.

- **Gmail** — Choose **⋮ → Show original**.
- **Hotmail / Outlook.com** — Choose **⋯ → View → View message source**.

You can also paste the full source or import one or more `.eml` files up to 150 KB each. Keep Mail Report open to build a queue. Closing the window clears it.

## Report spam

Review each message first. The full original can include private addresses, links and attachments. Only share messages you have permission to report.

**Spamhaus** — Add your [API key](https://auth.spamhaus.org/account) in settings and accept the terms if you agree. Choose **Send to Spamhaus** and confirm the batch. Mail Report skips successful reports and retries failed ones. Check your [dashboard](https://submit.spamhaus.org/dashboard/) for submission history.

**SpamCop** — Click **Prepare SpamCop** on a message, allow site access when prompted, and sign in if needed. Check the prefilled source, click **Process Spam**, and review the recipients before sending. No Spamhaus key is required.

Preparing a SpamCop report leaves the message in the Spamhaus queue. For SpamCop only, remove the message from the queue before sending a Spamhaus batch.
