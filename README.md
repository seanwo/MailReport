# Mail Report for Brave

**Version 1.0.4** · Independent desktop extension for the Spamhaus Threat Intel Community.

Use the toolbar icon to collect full original messages from Hotmail or Gmail, review them together, and submit only messages you identify as spam. Mail Report leaves your mailbox untouched. Reporting cannot guarantee a blocklist entry or fewer messages in your Junk folder.

## Update from 1.0.3

Keep your existing project in its original location so Brave continues to use the same extension ID. Finish any active submission and check the dashboard before reloading. Reloading closes the current queue and clears session-only keys.

From the project directory, assuming the patch is in Downloads, run these commands.

```bash
git apply --check ~/Downloads/MailReport-1.0.4.patch &&
git apply ~/Downloads/MailReport-1.0.4.patch &&
node --test tests/*.mjs
```

If the check fails, stop and check the installed version and local edits. The patch expects the 1.0.3 files. The test suite uses Node.js 24. The extension itself has no build step, package install or server dependency.

In Brave, go to `brave://extensions`, reload Mail Report and check that it shows 1.0.4. Open **Key saved** or **Add API key**. Review the linked Spamhaus terms and check the box if you agree. Choose **Done**. This new preference starts unchecked after updating from 1.0.3.

## New installation on macOS

1. Extract the project into a permanent folder.
2. Open `brave://extensions`. Enable **Developer mode** and click **Load unpacked**.
3. Select the **extension** directory containing manifest.json.
4. Pin the mint envelope icon in the Brave extensions menu.

## Key and settings

The header shows **Add API key**, **Key in session**, or **Key saved**. Click it to open settings. If there is no key, settings open automatically.

- Get a key from [Spamhaus account settings](https://auth.spamhaus.org/account). Keep a copy in a password manager. Do not share it in screenshots, support requests or commits.
- Paste only the token. Select **Remember on this device** on a trusted computer if desired, then **Use key**. An empty field keeps your current key when changing that choice.
- **Check API** requests the available email categories without sending mail. A successful lookup confirms access to that endpoint. Individual submissions are validated separately.
- Read the [Spamhaus terms](https://submit.spamhaus.org/terms-conditions/) and check the box if you agree. This choice is saved locally and can be unchecked in settings at any time. Check the current terms when sending. Each batch still requires your confirmation of permission to share the selected messages.
- **Done** closes settings. Save key changes with **Use key** first. **Forget key** removes the key from session and persistent storage. It does not revoke the token at Spamhaus.

The default session key disappears when Brave quits or the extension reloads. A remembered key is encrypted with AES-GCM in extension IndexedDB. Its non-extractable Web Crypto key lives alongside it in the same profile. Anyone controlling that profile can still use the token. Keep a separate password manager backup. Removing the extension or changing its ID can lose access to the saved key.

## Add messages

### Hotmail / Outlook.com

1. **Auto-capture** — In the message menu, choose **View → View message source**. With the full original open, click the Mail Report icon.
2. **Copy and paste** — Copy the complete original. Open **Paste source**, paste and select **Add to review**, or press ⌘V outside a text field in Mail Report.
3. **Download** — Right-click the message and choose **Download**. Save as .eml and choose **Import .eml files**. Use this option if Outlook shows headers only.

### Gmail

1. **Auto-capture** — Select **⋮ → Show original**, then click the extension icon in that tab.
2. **Copy and paste** — Choose **Copy to clipboard** in the original view. Paste in the extension as above.
3. **Download** — Select **⋮ → Download message** and use **Import .eml files**.

Leave the review window open as you switch between messages. Each capture adds to the top of the queue. Bulk import accepts multiple .eml files via selection or drag and drop. Webmail checkboxes do not import messages directly. If capture fails, try selecting the full source before clicking the toolbar icon. The help section opens only when you expand it.

A complete message needs headers, a blank line and the body. The extension skips identical raw content already in the queue, .msg files, invalid UTF-8 files and messages over 150,000 bytes. It never truncates content. Never open suspicious attachments.

## Review and submit

Review each full source. It can contain private addresses, tracking links, tokens, attachments and previous conversations. Skip sensitive mail. Sender and subject fields can be forged. Remove any message you are unsure about and edit the shared reason if needed.

| Status | Next submission |
| --- | --- |
| Pending | Included |
| Submitted | Skipped |
| Already reported | Skipped and counted in Submitted |
| Failed | Included for retry |

The send button counts pending and failed reports. Check the [dashboard](https://submit.spamhaus.org/dashboard/) before retrying an uncertain delivery. The dashboard opens separately and may require a Spamhaus login. It does not clear the queue.

Confirm the count and permission to share. Before sending, Mail Report looks up spam categories and uses spam or source-of-spam only when available for email or all submission types. If lookup fails, it sends no email. Reports go to Spamhaus in queue order, newest first, one request at a time. **Stop after current report** prevents subsequent sends. A rejected request can halt the batch. The error includes a safe hint when possible. Never share your raw message or key for troubleshooting.

**Remove** and **Clear all** affect only the local queue. Closing the review window clears its in-memory messages and statuses. Switching to another window or minimizing keeps the queue. Previously submitted messages remain visible until you remove them or close the window.

## Privacy and testing

The toolbar action uses activeTab and scripting to check visible source views on supported webmail sites only when invoked. The extension stores the terms choice locally. It does not save the queue to disk, sync credentials, watch the inbox or use analytics. The API host permission covers submit.spamhaus.org. The dashboard, terms and key links open official Spamhaus pages.

Run `node --test tests/*.mjs` from the project directory. Tests use simulated browser storage, DOM and API responses. They never contact Spamhaus. A local preview can also be tested with **Paste source** using the sample below. Add it to review and remove it without sending.

```text
From: Test <test@example.invalid>
Date: Sat, 19 Dec 2026 08:00:00 -0600
Subject: Local preview

This is a fictional email for preview only.
```

[Spamhaus API documentation](https://submit.spamhaus.org/api/) · [Reporting rules](https://submit.spamhaus.org/faq/)
