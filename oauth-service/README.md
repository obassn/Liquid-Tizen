# Private Clean Home OAuth service

This optional service connects one household to **either SmartThings or Google Nest**. Run one instance with its own host and storage per provider. The TV obtains short-lived access tokens here and sends device commands directly to the provider. The Setup computer can be turned off. Your HTTPS service and the provider must remain reachable for token renewal.

Use a server you control. Anyone with the device key can obtain the same account access as the TV. Never give the key to another household or paste it into a public demo. The supported deployment is one Linux process on a server with a private persistent filesystem and trusted TLS reverse proxy.

## 1. Register the provider

Choose a dedicated HTTPS origin such as `https://login.example.org`. Register the exact redirect URI `https://login.example.org/callback`. Use the actual host, including any nonstandard port.

- **Samsung** — Create a [SmartThings service integration](https://developer.smartthings.com/docs/service-integrations/oauth) with authorization code credentials and the scopes `r:locations:* r:devices:* x:devices:* r:scenes:* x:scenes:*`. Use an integration authorized by Samsung for your account. This helper implements the OAuth flow and [refresh rotation](https://developer.smartthings.com/docs/service-integrations/token-management). It does not implement a public marketplace integration, subscriptions or lifecycle webhooks.
- **Google Nest** — Follow [Google Device Access enrollment and authorization](https://developers.google.com/nest/device-access/authorize). Enable the Smart Device Management API. Create a Web application OAuth client with the redirect URI above, associate the client with your Device Access project and grant the chosen household access. Use the **Device Access project ID** in `BROKER_PROJECT`. The service requests offline consent for `https://www.googleapis.com/auth/sdm.service`. Google testing or account policies may require renewed consent.

## 2. Run the server

Use Go 1.24 or newer. From this directory run `go test ./...` and `go build -o oauth-service .`. There are no external Go dependencies. Give the process a dedicated, unprivileged user. Configure these environment variables with your service manager or secret store.

| Setting | Value |
|---|---|
| `BROKER_ORIGIN` | Public HTTPS origin with no path or trailing slash |
| `BROKER_PROVIDER` | `samsung` or `nest` |
| `BROKER_CLIENT_ID` | OAuth client ID |
| `BROKER_CLIENT_SECRET` | OAuth client secret |
| `BROKER_PROJECT` | Nest Device Access project ID, omitted for Samsung |
| `BROKER_ADMIN_PASSWORD` | Random password, at least 32 characters |
| `BROKER_STORAGE_KEY` | Separate random 32-byte key, unpadded base64url |
| `BROKER_DATA_DIR` | Absolute private directory such as `/var/lib/clean-home-oauth`, mode 0700 |
| `BROKER_PORT` | Optional loopback port, defaults to 8787 |

Generate the admin password and storage key **separately**. Run this command twice in a private terminal, storing each result securely.

```sh
openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'
```

Keep the storage key separate from the data directory and source code. Start the binary with these settings. It listens only on `127.0.0.1`. Proxy the dedicated public HTTPS host to that listener, preserving the Host header, the request path and query, Authorization header, cookies and response headers. For example, with Caddy on the same host and a valid domain:

```caddy
login.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

Disable proxy/CDN logs of URLs, headers, bodies and cookies, including error traces. Never cache these routes. The callback query contains a temporary code. Enforce request limits at the proxy, keep the server clock synchronized and use a certificate trusted by both browser and TV. Use one process per data directory. A second writer could lose rotated credentials.

## 3. Connect the TV

1. In Setup → Connections choose the matching private OAuth provider. Enter the HTTPS origin and select **Open sign-in in browser**.
2. At `/connect` sign in as `admin` with your broker password. Follow the provider link in that same browser and approve access. The callback checks a short-lived, single-use state and a secure session cookie.
3. Copy the 43-character device key from the callback into Setup and finish pairing. The key is shown once. A successful new authorization replaces the previous device key for this instance.
4. Install or apply the TV configuration, then complete any pairing prompt on the TV. Keep the device key private and distinct from the separate Setup pairing code.

## Operations

`POST /v1/token` accepts a bearer device key and JSON `{"provider":"samsung"}` or `{"provider":"nest"}`. The optional `rejected` field is the last access token rejected by the provider. Only a matching current token forces renewal. The response includes `provider`, `access_token`, `expires_in` in seconds and `project`. The service allows credential-free CORS preflight for TV web runtimes. Only requests with the correct bearer key can receive tokens. A 401 indicates a missing, invalid or revoked device key. Retry a 503 later and check upstream availability and disk access.

Refreshes are serialized. New tokens are encrypted using AES-GCM and atomically saved in `grant.bin` before acknowledgement. The service stores a digest of the TV key. A restart can reuse the saved grant with the same configuration. If storage is lost, a rotating grant is interrupted during a crash, or credentials change, reconnect. Restoring an old disk backup can restore an old device key. Revoke the provider grant before discarding or restoring storage.

For immediate broker disconnection visit `/revoke`, sign in as admin and submit the confirmation form. This invalidates the device key, cancels pending sign-ins and replaces the local stored grant. Existing provider access tokens can remain valid until expiry. Also remove the linked service in SmartThings or [unlink the Google account](https://developers.google.com/nest/device-access/authorize) to revoke access at the provider. If you see a storage error, retry the operation before restarting the service.
