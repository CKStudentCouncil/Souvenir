# Cloud Functions

All functions run in `asia-east1` on Node.js 22.

| Function | Trigger | What it does |
|---|---|---|
| `createOrder` | Callable (checkout page) | Validates the order, prices it from `shared/catalog.js`, assigns an ID like `CKS202611050001-4A9C7E21B8D3` (per-school daily serial plus a random suffix) and saves it with the buyer's uid. Max 10 orders per email per day for non-staff |
| `claimOrders` | Callable (staff login) | Moves a guest's orders to the account they signed in as (proven with the guest's ID token), and gives staff their orders from before `ownerUid` existed |
| `sendOrderQRCode` | New document in `orders` | Emails the order confirmation with a pickup QR code (links to `/admin/orders/<id>`) |
| `prepareOrderNotification` | Callable (admin and survey results pages, admins only) | Saves a payment / pickup / custom notice or the survey invitation (`/survey`), and its recipients, as `notificationJobs/{id}`. Nothing is sent yet |
| `sendOrderNotification` | Callable (admins only) | Puts that job's BCC batches (49 buyers each) in `mailQueue`. Safe to call again with the same job: queued batches are never resent |
| `getOrderNotificationStatus` | Callable (admins only) | Reports how many recipients SES has accepted, failed or left uncertain |
| `processMailQueue` | Every minute | Sends due `mailQueue` messages through SES, paced to `SES_RECIPIENTS_PER_SECOND` (default 14). Only explicit SES rejections are retried; a send whose result is unknown is marked uncertain, never resent |
| `mcp` | HTTPS (2nd gen) | The read-only MCP server for AI tools and its OAuth endpoints (see [MCP](#mcp-唯讀連線-ai-tools)) |
| `mcpAuthorization` | Callable (`/admin/mcp/authorize`, super admins only) | Approves or denies an AI tool's sign-in |

Bulk email works the same way as the ticket system: buyers are in BCC and the To is the council mailbox (`NOTIFY_TO` in `lib/mailQueue.js`). Delivery continues after the admin page is closed, and the page shows the progress.

## Layout

```text
index.js                 # order functions; re-exports the rest
lib/common.js            # Firebase Admin, region and role checks
lib/notifications.js     # bulk email jobs (prepare / queue / status)
lib/mailQueue.js         # the mail queue and its scheduled worker
lib/mailQueueCore.js     # queue logic, shared with the ticket system
lib/orders.js            # order validation, pricing and order-ID generation
lib/emailTemplates.js    # confirmation and notification emails (shared layout)
lib/surveyEmailTemplate.js  # survey invitation email (its own page)
lib/mailer.js            # AWS SES transport and sender address
lib/credentials.js       # names of the passwords and API keys (see Credentials)
lib/mcp/                 # MCP 唯讀連線 for AI tools (see MCP below)
├── index.js             # the mcp HTTPS function and the mcpAuthorization callable
├── oauth.js             # OAuth 2.1: client registration, authorize, token (PKCE)
├── tokens.js            # HMAC-signed clients, codes and tokens (nothing stored)
├── rpc.js               # the MCP protocol (JSON-RPC, stateless Streamable HTTP)
├── tools.js             # the read-only tools: Firestore, Auth, Cloud Logging
├── values.js            # Firestore values to JSON and back, filters, grouping
└── guide.js             # what the AI is told about the data
shared/                  # catalog, pricing, settings and small helpers; also imported by the website
```

## Setup

```bash
cd functions
npm install
```

## Credentials

They live in `functions/.env.cksc-merchandis` on the computer of whoever deploys. `firebase deploy` reads the file and sets them as environment variables of the functions, which is free. They used to be Secret Manager secrets, which are billed for every stored version.

```bash
# AWS SES (email)
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=              # e.g. ap-northeast-1
SENDER_EMAIL=            # an SES-verified address
# MCP, see below; 32+ characters
MCP_SIGNING_KEY=
```

- **Never commit this file**: the repository is public. `.gitignore` covers it, and `firebase.json` keeps it out of the uploaded source.
- Keep a copy in the council's password manager. A deploy asks for any that is missing, and fails when it cannot ask.
- Anyone who can view the functions in the Google Cloud console can read the values, so give project access only to people who may have them.
- To change one, edit the file and redeploy the functions.

### Moving from Secret Manager (once)

1. Copy the current values into the file (nothing is printed or deleted):
   ```bash
   cd functions
   npm run secrets:export
   ```
2. Deploy every function, then check that email and the MCP connection still work:
   ```bash
   firebase deploy -P cksc-merchandis --only functions
   ```
3. Only then delete the secrets. This cannot be undone, and any function not redeployed in step 2 stops working:
   ```bash
   gcloud secrets list --project cksc-merchandis
   gcloud secrets delete NAME --project cksc-merchandis   # for each one
   ```

## Test locally

```bash
npm run serve
```

This starts the Functions emulator. Emails are only sent when the credentials are available.

```bash
npm test
```

Runs the unit tests in `lib/*.test.js`.

## Deploy

```bash
firebase deploy --only functions
```

`sendSurveyInvitation` was replaced by `prepareOrderNotification` with `type: 'survey'`; let the deploy delete it. `processMailQueue` needs Cloud Scheduler, which the Blaze plan includes.

After changing `shared/catalog.js` (prices, products), deploy the functions **and** the website so both use the same prices.

## Logs

```bash
npm run logs
```

## MCP 唯讀連線 (AI tools)

Super admins can connect an AI tool (Claude on the web, desktop or phone as a custom connector, Claude Code, Cursor, VS Code, anything that speaks remote MCP with OAuth) to everything the project holds, read-only: every Firestore collection and subcollection, Firebase Auth accounts and the functions' logs. Then they can ask it things like "how many unpaid orders are left" or "compare this year with last year at the same point". The code is in [lib/mcp/](lib/mcp/), ported from the ticket system's; the site's side is `/admin/mcp` (the address, how to connect, revoking) and `/admin/mcp/authorize` (where a super admin approves a tool).

How it holds together:

- **One HTTPS function, `mcp`** (2nd gen), serves the MCP endpoint at `/mcp` and the OAuth endpoints the MCP spec asks for (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/register`, `/authorize`, `/token`). Clients use its **run.app** address, which serves every path, `/.well-known` included; the `cloudfunctions.net` one does not.
- **Known tools only.** A code is sent only to the AI tools listed in `REDIRECT_HOSTS` and `REDIRECT_SCHEMES` ([lib/mcp/oauth.js](lib/mcp/oauth.js): Claude, VS Code, Cursor) or to the computer itself (`http://localhost`, Claude Code). Anyone can register a client under any name, so without the list one sending the code to its own site could pass for Claude on the approval page. Another tool fails to connect with `invalid_redirect_uri` until its host or scheme is added there.
- **Read-only by IAM.** `mcp` runs as `MCP_SERVICE_ACCOUNT` (default `mcp-readonly@cksc-merchandis.iam.gserviceaccount.com`, override in `functions/.env`), which has viewer roles only, so a write would be refused even if the code tried one. The tools never write.
- **Nothing is stored.** Clients, sign-in requests, codes and tokens are HMAC-signed with `MCP_SIGNING_KEY` ([lib/mcp/tokens.js](lib/mcp/tokens.js)). Codes last 2 minutes and need the client's PKCE verifier. Access tokens last an hour, refresh tokens 30 days, renewed while used, at most 90 days after the approval.
- **Checked on every request**: the account must still be `super_admin`, and its grant must be newer than `mcpAccess/{uid}.revokedBefore`, which 撤銷我的所有授權 on `/admin/mcp` sets (`firestore.rules`). Changing `MCP_SIGNING_KEY` cuts off every grant at once.
- **Audit trail**: every tool call is logged (`[mcp] tool call`, with the account's uid, the tool and its arguments) in Cloud Logging, and so is each approval (`[mcp] client approved`).
- **Cost**: each document read is a Firestore read. `group_by` and `scan` read up to 20,000 documents per call by default (200,000 at most); `aggregate` is cheap.
- **What the AI is told** about the collections is in [lib/mcp/guide.js](lib/mcp/guide.js). The catalog, schools, roles and sale window come from `shared/`; update the collection list there when collections change.

### Setting it up

1. Make the signing key, at least 32 characters (the output of `openssl rand -base64 48`), and put it in `functions/.env.cksc-merchandis` as `MCP_SIGNING_KEY`.
2. Make the read-only service account and give it the viewer roles:
   ```bash
   gcloud iam service-accounts create mcp-readonly --display-name="MCP read-only" --project cksc-merchandis
   for role in roles/datastore.viewer roles/firebaseauth.viewer roles/logging.viewer roles/logging.logWriter; do
     gcloud projects add-iam-policy-binding cksc-merchandis --condition=None --role="$role" \
       --member=serviceAccount:mcp-readonly@cksc-merchandis.iam.gserviceaccount.com
   done
   ```
   If the Auth tools answer `PERMISSION_DENIED` about using the project's services, also give it `roles/serviceusage.serviceUsageConsumer`.
3. Deploy the rules and the two functions (the first 2nd-gen function may ask to enable the Cloud Run and Eventarc APIs):
   ```bash
   firebase deploy --only firestore:rules,functions:mcp,functions:mcpAuthorization
   ```
4. Find the function's run.app address and put it, with `/mcp` on the end, in `MCP_SERVER_URL` in `shared/config.js`; deploy the site:
   ```bash
   gcloud run services describe mcp --region asia-east1 --project cksc-merchandis --format='value(status.url)'
   ```
5. On `/admin/mcp` (menu: AI 資料連線), follow 怎麼連線. In Claude: Settings → Connectors → Add custom connector, paste the address, Connect, sign in on the site and press 允許讀取.
