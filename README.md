# Mail Report for Brave

Capture spam from Gmail or Hotmail / Outlook.com and report it to Spamhaus, SpamCop, or both. Mail Report leaves your mailbox unchanged.

## Install

1. Download and extract the project, or clone the repository.
2. Open `brave://extensions` and enable **Developer mode**.
3. Click **Load unpacked**, select the `extension` folder, and pin Mail Report to the toolbar.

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
