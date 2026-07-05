# Prompt for Claude Cowork: set up multiplayer.earth DNS in Namecheap

Copy everything below the line into a Claude Cowork session with browser access. Rye should already be logged into namecheap.com in the browser.

---

I need you to add DNS records for my domain multiplayer.earth in Namecheap so it points at my Railway deployment. I'm already logged into Namecheap in this browser.

Steps:

1. Go to https://ap.www.namecheap.com/domains/list/ and find **multiplayer.earth**. Click **Manage**.
2. Open the **Advanced DNS** tab.
3. In Host Records, DELETE any default parking records if present: the "URL Redirect Record" for host `@`, and the "CNAME Record" for host `www` pointing to `parkingpage.namecheap.com`.
4. Add these four records exactly (use "Add New Record"):

| Type | Host | Value | TTL |
|---|---|---|---|
| ALIAS Record | `@` | `ar1yasdq.up.railway.app` | Automatic (5 min) |
| CNAME Record | `www` | `wxgg1bsq.up.railway.app` | Automatic |
| TXT Record | `_railway-verify` | `railway-verify=572a2a39a641cde66eef90b113b31301d36eaf8c99ded6a1aab9958ccd1a0561` | Automatic |
| TXT Record | `_railway-verify.www` | `railway-verify=98272f1e984cbdc5f49d23428dc560cf7c047fb688dea09c6583c6567ef313de` | Automatic |

Important details:
- The root record must be an **ALIAS Record** (Namecheap's flattening record), NOT a CNAME, because CNAME at the root would block the TXT records.
- Paste the TXT values exactly as single strings starting with `railway-verify=`.
- Click the green checkmark to save each record, and confirm all four appear in the list before finishing.

5. Verify: after saving, run a DNS check by visiting https://dnschecker.org/#TXT/_railway-verify.multiplayer.earth and confirm the TXT value appears (may take a few minutes).
6. Then visit https://multiplayer.earth/health in a new tab. Success looks like the JSON `{"ok":true}`. If you get a Railway "Application not found" page or a certificate warning, that's normal for up to an hour while Railway verifies the domain and issues the TLS certificate; check again later rather than changing anything.

Do not modify any other records or domains. When done, report exactly which records you added and what the verification checks showed.
