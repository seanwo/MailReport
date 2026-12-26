# SpamBeacon Privacy Policy

*Last updated December 25, 2026*

SpamBeacon helps you review and report unwanted email. It runs locally in your browser. The extension does not send your emails or API keys to the developer. It contains no advertising, analytics, or tracking and does not sell user data.

## Information accessed and used

SpamBeacon processes the original emails you capture, paste, or import so you can review them, identify duplicates, and report spam. Each original includes the headers, addresses, subject, message body, and any attachments.

Clicking the toolbar icon gives SpamBeacon temporary access to the active tab. Ongoing webmail access is optional and off by default on a fresh install. The **Capture** button requires ongoing access for the selected provider. You can enable it when using **Capture** or manage it in **Settings → Webmail access**. Uncheck a provider to revoke ongoing access. Paste and import require no webmail access.

An ongoing grant allows the extension to read and change site data across the selected provider’s sites, including your inbox. Gmail covers `mail.google.com`. Outlook covers `outlook.live.com`, `outlook.office.com`, and `outlook.office365.com` together. Yahoo Mail covers `mail.yahoo.com` and its subdomains. On those subdomains, SpamBeacon checks for message source only on recognized raw-message URLs.

SpamBeacon checks the active tab for visible or selected original message source only when you click the toolbar icon or **Capture**. If you approve access during Capture, it checks that the same tab is still active and matches the selected provider before reading the source. It does not monitor your inbox in the background, request your mailbox password, or modify your messages.

## Data sharing

SpamBeacon shares complete original emails directly with the following services over HTTPS. **Skip sensitive or confidential mail.**

- **Spamhaus** receives the original, reporting category, and reason when you confirm a Spamhaus report.
- **Spam.org** receives the original and reporting reason only for messages you select and confirm. Spam.org may share the original with complaint recipients, including the sender, and may make the subject public.
- **SpamCop** can access the original as soon as SpamBeacon fills its web form, before you submit a report. When you click **Prepare SpamCop**, SpamBeacon checks the SpamCop tab’s address, sign-in status, and form before filling it. You review and submit the report on SpamCop’s website.

SpamBeacon sends each API key only to its corresponding service to check access and authenticate reports. Key checks send no email content. Spamhaus checks request reporting categories. The unofficial Spam.org check uses the response to an empty request to infer whether the key appears valid.

Each service handles the information it receives under its own privacy practices. Clearing the queue cannot retract shared information or remove a message from a SpamCop tab.

## Data storage and retention

- **Messages** stay in the review queue in memory until you remove them or close the review window.
- **API keys** stay in browser session memory by default. You choose how to store each API key separately. **Remember on this device** saves that key locally using AES-256-GCM encryption. The encryption key resides in the same browser profile, so use this option only on a trusted device. Use **Forget Key** to remove a service’s stored key.
- **Preferences** for the first-use privacy acknowledgement and acceptance of service terms stay in your browser profile until you change or clear them.

SpamBeacon does not sync messages or credentials between devices.

## Limited Use

SpamBeacon’s use and transfer of user data comply with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements.

## Contact

For privacy questions, contact [privacy@seanwolabs.com](mailto:privacy@seanwolabs.com). You can encrypt your email using our [OpenPGP public key](docs/seanwolabs.asc). Please leave out original emails, API keys, and other sensitive information.

**Fingerprint**

```text
380C B64B C364 AA0F 15A3  DD75 1FEC 22AB 4187 E3E5
```

[View on keys.openpgp.org](https://keys.openpgp.org/vks/v1/by-fingerprint/380CB64BC364AA0F15A3DD751FEC22AB4187E3E5)
