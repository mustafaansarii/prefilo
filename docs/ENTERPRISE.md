# Enterprise deployment & policy

The extension reads **managed storage** (`chrome.storage.managed`), so IT admins can restrict it with normal
browser policy on Chrome, Edge and Opera. The schema is `extension/public/managed_schema.json`. Policy can only
*restrict*; it can never weaken a safety rule (the extension never submits, and never fills secrets, consent or identity fields).

| Key | Type | Effect |
|---|---|---|
| `disableAi` | boolean | Force all AI features off. |
| `allowedAiHosts` | string[] | AI only works when the endpoint host matches (`*.corp.example` supported). |
| `forcedAiEndpoint` | string | Every user must use this OpenAI-compatible endpoint (for example an internal LLM gateway). |
| `forcedAiModel` | string | Force a model name. |
| `disableAutoFill` | boolean | Turn automatic filling off; the manual Fill button and Alt+F still work. |
| `disableAiCvParsing` | boolean | Never send CV text to AI. |
| `blockedSites` | string[] | Host patterns where filling is never allowed. |
| `allowedSites` | string[] | If set, filling is **only** allowed on these host patterns. |

Users see a "Managed by your organization" notice in Dashboard → AI settings.

## Example policy
```json
{
  "allowedAiHosts": ["llm-gateway.corp.example"],
  "forcedAiEndpoint": "https://llm-gateway.corp.example/v1/chat/completions",
  "disableAiCvParsing": true,
  "blockedSites": ["*.corp.example", "*.bank.example"]
}
```

Replace `<EXTENSION_ID>` with the store ID (Chrome Web Store or Edge Add-ons ID).

**Chrome on Linux:** `/etc/opt/chrome/policies/managed/jaa.json`
```json
{ "3rdparty": { "extensions": { "<EXTENSION_ID>": { "disableAi": true } } } }
```

**Chrome on Windows (registry):** `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<EXTENSION_ID>\policy`
**Edge on Windows (registry):** `HKLM\Software\Policies\Microsoft\Edge\3rdparty\extensions\<EXTENSION_ID>\policy`
Create one value per key (REG_DWORD 1 for booleans; lists as REG_SZ JSON). Google Admin console and Intune can push the same JSON.

**Force-install:** use the `ExtensionInstallForcelist` policy with the store ID.

Check what the browser received at `chrome://policy` or `edge://policy`.

Firefox does not use this schema. Use Firefox's `policies.json` to force-install or block the add-on; per-extension managed storage on Firefox needs a native manifest and isn't supported here yet.
