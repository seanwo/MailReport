# SpamBeacon · Chrome Web Store

## Store listing

The [manifest](../extension/manifest.json) supplies the name and summary. The other fields appear in the [Store listing tab](https://developer.chrome.com/docs/webstore/cws-dashboard-listing).

| Field | Value |
| --- | --- |
| Name | SpamBeacon |
| Summary (short description) | Report spam. Help stop it at the source. Review and report unwanted email to multiple spam and abuse reporting services. |
| [Category](https://developer.chrome.com/docs/webstore/best-practices) | Privacy & Security |
| Language | English |
| Homepage URL | https://github.com/seanwo/SpamBeacon |
| Support URL | https://github.com/seanwo/SpamBeacon/issues |

### Detailed description

```text
Review and report unwanted email to multiple spam and abuse reporting services from one convenient window. Queue several emails, inspect each original, and check which reports succeeded or need another try.

Add messages
• Capture — Open “Show original” in Gmail or “View message source” in Outlook.com (Hotmail), then click the SpamBeacon toolbar icon to grant temporary access to the active tab. After you accept the first-use privacy notice, SpamBeacon checks the tab’s address and looks for visible or selected message source on supported webmail pages.
• Paste source or Import .eml — Use these options with any email provider or app that lets you copy the complete original message source or export it as a UTF-8 .eml file. In Proton Mail, choose More (⋯) → Export, then use Import .eml in SpamBeacon.

Supported reporting services
• Spamhaus — Review the queued messages and confirm the batch to send them to Spamhaus. You’ll need a Spamhaus account and API key.
• Spam.org — Add a Spam.org API key alongside your Spamhaus key to file complaints for individual messages. Select only mail you never subscribed to. Spam.org may share the email with the sender and make the subject public.
• SpamCop — Choose Prepare SpamCop to fill its web form. SpamCop can read the email as soon as the form is filled. You review and submit it on SpamCop’s site. For SpamCop alone, remove the message from the queue before submitting a batch.

Protect your privacy
Reports include the complete original email, including headers and attachments. Skip sensitive mail. Each API key goes only to its service to check access and authenticate reports. Closing the window clears the local queue.

SpamBeacon does not monitor or change your inbox. Reporting cannot guarantee that a sender will be blocked or that spam will stop.
```

## Privacy practices

These answers map the [extension manifest](../extension/manifest.json) and [privacy policy](../PRIVACY.md) to the [Chrome Web Store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

### 1. Single purpose description

```text
SpamBeacon helps users review and report suspected spam. Users capture an original email from a supported webmail provider, paste its source, or import an .eml file. They review each message and choose which supported reporting services receive it through API or manual submission.
```

### 2. Permission justification

#### activeTab

```text
Clicking the toolbar icon grants temporary access to the selected tab. After the user accepts the privacy notice, SpamBeacon checks the tab’s address and looks for visible or selected original email source on supported webmail pages. The Capture button reuses existing access. This avoids permanent access to webmail or background inbox monitoring.
```

#### scripting

```text
SpamBeacon runs bundled code to read the original message source the user opens or selects in supported webmail. When the user chooses Prepare SpamCop, bundled code checks for a signed-in page and an empty reporting form, then fills it with the selected email. SpamCop can read the email immediately. The user reviews and submits the form on SpamCop.
```

#### storage

```text
SpamBeacon uses chrome.storage.session for API keys during the browser session and chrome.storage.local for the privacy acknowledgement and each service’s terms acceptance. If the user chooses Remember on this device, SpamBeacon stores the key encrypted in local IndexedDB. The email queue stays in window memory.
```

#### Host permissions

```text
https://submit.spamhaus.org/* — Check the user’s Spamhaus API key, look up reporting categories, and send confirmed spam reports containing the complete original email.

https://api.spam.org/* — Check the user’s Spam.org API key with an empty request and send the complete original email only for complaints the user selects and confirms.

https://www.spamcop.net/* — When the user chooses Prepare SpamCop, check the sign-in state and fill a verified, empty reporting form with the original email. The user submits it manually.

https://members.spamcop.net/* — Continue the same user-requested preparation when SpamCop directs the user to its members site. Verify the signed-in form before filling it and leave submission to the user.
```

#### Remote code

**No.**

```text
All executable code ships with SpamBeacon. The extension reads API responses as data and runs only bundled scripts for capture and form preparation. It does not download or execute remote code.
```

### 3. Data usage

The selections follow [Google’s data categories](https://developer.chrome.com/static/docs/webstore/cws-dashboard-privacy/image/screenshot-data-certifi-1955439870c37.png).

| Category | Select | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | Original headers include sender and recipient addresses and may include names. |
| Health information | No | No feature requests or extracts health records. |
| Financial and payment information | No | No feature requests or extracts financial or payment records. |
| Authentication information | Yes | Users supply API keys for authentication with the corresponding service. |
| Personal communications | Yes | Reports include complete emails, including headers, bodies, and attachments. |
| Location | No | SpamBeacon does not look up the user’s IP address or determine their location. Routing IP addresses in original email headers are included under personal communications. |
| Web history | No | SpamBeacon checks individual tab addresses for capture and form safety. It does not build or transmit a browsing history. |
| User activity | No | SpamBeacon does not track clicks, scrolling, keystrokes, or browsing behavior. |
| Website content | Yes | Capture reads message source displayed in webmail. SpamCop preparation inspects the reporting page. |

#### [Limited Use certifications](https://developer.chrome.com/docs/webstore/program-policies/limited-use)

- SpamBeacon does not sell user data. Transfers to reporting providers support user-directed spam reporting.
- All uses and transfers serve that single purpose.
- No data is used or shared for lending or credit decisions.

### 4. Privacy policy URL

```text
https://github.com/seanwo/SpamBeacon/blob/main/PRIVACY.md
```

[Chrome Web Store User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
