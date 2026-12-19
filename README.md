# Mail Report for Brave

Independent desktop extension for the Spamhaus Threat Intel Community. It submits spam reports. It does not filter your mailbox, delete messages, or guarantee fewer emails. You do not need to connect your Gmail or Microsoft account.

## Install on a Mac

1. Unzip the download. Move the MailReport folder somewhere permanent, such as Documents.
2. Type brave://extensions in Brave. Enable Developer mode and click Load unpacked.
3. Select the **extension** folder inside MailReport. It contains manifest.json. Keep the folder there while you use the extension.
4. Open Brave’s Extensions menu and pin Mail Report. The icon is a mint envelope.

## Check the window without sending anything

Click the toolbar icon. Choose **Paste source** and paste only the following sample, including the blank line. Click **Add to review**. Check that you see “Local preview” in the queue, then click **Clear all**. Never submit this example. This local preview makes no network request. Check API contacts Spamhaus only for categories. Sending requires a separate confirmation.

    From: Test <test@example.invalid>
    Date: Sat, 19 Dec 2026 08:00:00 -0600
    Subject: Local preview

    This is a fictional email for preview only.

## Connect your key

Visit https://auth.spamhaus.org/account and use API Key Creation. Save the key immediately in a password manager. The portal only shows it once. Never share a key in chat, a screenshot or email. Paste the token alone under **Add API key** in the extension and choose **Use key**. You can review messages without a key. Click Check API to query the Spamhaus category list with your key. This sends no email and does not guarantee that a specific report will be accepted.

The key is held in Brave extension session storage. Use **Key in session → Forget** to remove it. Closing the review window clears its queue but leaves the key available until the browser session ends. Forgetting a key does not revoke it at Spamhaus.

## Report an email

- **Hotmail / Outlook.com on the web** — Right-click a message in Junk and choose Download. Select .eml if offered. Click Mail Report and drop the .eml into the window, or use Choose files for several messages. If the message menu offers View → View message source, try clicking Mail Report with the full source open. View message details sometimes shows only headers, which cannot be used alone.
- **Gmail on the web** — Open one message, use its three-dot menu → Show original, then click Mail Report in that new tab. If the source is not detected, use Copy to clipboard and Paste source → Add to review. You can also use the message menu → Download message and import the .eml.
- **Batch** — Keep the window open. Add more messages by repeating the toolbar action on source views, or select several .eml files at once. Webmail checkboxes do not import messages directly. Files stay on your computer until you remove them. Avoid opening suspicious files or attachments in a mail client.

If the layout is unfamiliar, select the entire original message source and click the extension icon again. Alternatively copy it, click the drop area and press Command+V on Mac or Ctrl+V on Windows. This uses only the text you paste. No clipboard permission is requested. If Outlook shows only headers, use Download to get a complete .eml.

Source capture depends on the webmail page layout. If Brave asks for access, allow it only on the intended page. Use file import if capture fails. .msg files, incomplete headers, messages above 150,000 bytes and invalid UTF-8 files are skipped. Raw content is never truncated.

## Review and submit

Review each full source. It may include private addresses, tracking links, access tokens, attachments and prior conversations. Skip messages with sensitive information. Report only spam you received and are authorized to share. Before each batch, the extension looks up the current spam categories and chooses spam or source-of-spam only when listed for email or all submission types. If the lookup fails, the extension sends no mail. Edit the shared reason if needed. Remove any unwanted rows. Review the terms, tick the box, click Send and confirm the count. Keep the window open. Reports cannot be recalled.

The tool sends each pending message directly to Spamhaus, in order, one request at a time. Stop cancels remaining reports after the current one finishes. If delivery is uncertain, check your Spamhaus submission history before trying again. Completed and duplicate rows are skipped on subsequent sends while this window stays open. A rate limit, access denial or uncertain result stops the batch. No unlimited quota is promised. A successful report does not guarantee listing.

## Permissions and testing

The toolbar action uses activeTab and scripting to look for visible source text in known Gmail and Outlook web views only when invoked. The extension needs access to submit.spamhaus.org for reporting. It has no background inbox watcher, third-party reporting server or analytics. Raw messages are displayed as plain text. The sender and subject in the summary come from the message and may be forged.

The extension is unpacked and has no automatic updater. To uninstall, remove it at brave://extensions. Local tests use Node 24 with simulated browser and API responses. From MailReport run node --test tests/*.mjs. No live mailbox, Brave UI or live API submission was tested during packaging.

A rejected report stops the batch. The status shows the HTTP code, any different API status and the category. The tool maps known error messages to short hints without displaying the original response, which could include private data. If the source is rejected, try an intact .eml download. Do not share your key or message source for support.

API documentation — https://submit.spamhaus.org/api/
Reporting rules — https://submit.spamhaus.org/faq/
