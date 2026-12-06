# Which AI apps may connect to /api/mcp, and how a client is trusted

Date: 2026-12-06. Status: **accepted** by the owner (6 Dec). Build ticket: SUC-90, then SUC-89. File it as `docs/adr/0007`.

Revised five times after acceptance, the same day:
1. Section 6 carries the owner's rule for money tools ("Apply the new rule to all").
2. The owner answered the open points on Collections, the Invite link and the consent boxes. Sections 4 and 6 carry the answers, and section 9 is closed.
3. Section 2 says how ChatGPT's document declares its auth method, found while building SUC-90. The rule itself is unchanged: we take `none` only.
4. After the security review of PR #277: section 3 says who a metadata fetch is counted against and how long a failure is kept; section 4 adds the `client_id` path to the consent page (PM's yes); section 5 lists every limit for unknown apps, by host, per person and for all unknown apps together.
5. The live ChatGPT test moves from "before merge" to directly after the first Production deploy (PM's decision; Consequences).

Owner decisions (question dialogs, 6 Dec):
1. ChatGPT and Gemini first, plus any MCP app. "Known list full, others read-only + warning". "Security checks, you approve".
2. "Gemini as an unknown app": no special handling. The known list is Claude and ChatGPT.
3. "Keep for known apps": `confirm_slip`, `reject_slip`, `start_settlement` and `mark_transfer_sent` stay for Claude and ChatGPT. Unknown apps never get them.
4. "Yes, with security's limits": unknown apps read Trips, Members' names, amounts, Balances and expenses.
5. The limits for unknown apps in section 5 are accepted as written. The SSRF rules in section 3 are merge blockers.
6. "Apply the new rule to all": for every AI app, money tools add, and edit only a record that this person's AI connection created. Delete, and editing records made in the app, are removed from the AI.
7. "Create, but not show the link": `create_invite_link` still makes a new Invite link, and never returns it to the AI app.
8. "A third box: manage Members": the consent page has three write boxes (section 4).

PM decision (6 Dec): Collections follow the money rule in decision 6.

Related: note 7 / SUC-89 (the one write box splits into three: "write the Itinerary", "record money" and "manage Members and Invite links").

## Context

Today (SUC-29) only Claude can connect.

**How a client is identified today**
- An OAuth client names itself with a **Client ID Metadata Document (CIMD)**. Its `client_id` is an https URL. The document at that URL lists the client's name and redirect URIs.
- We fetch the document only when its host is in `CLIENT_HOSTS` (`claude.ai`, `claude.com`, `anthropic.com`), in `src/server/oauth/client-metadata.ts`. There is no Dynamic Client Registration (DCR).
- The fetch is https only, follows no redirects, and is capped at 5 s and 10 KB. A good document is cached for a day.
- The document must name itself (`client_id` equals the URL) and be a public client (`token_endpoint_auth_method` absent or `none`).
- The redirect URI must be listed in the document exactly. A loopback URI (Claude Code) may use any port.

**Tokens and consent**
- Tokens are opaque and stored hashed. Access tokens last 60 minutes and refresh tokens 30 days, rotated, with reuse detection. Every token is bound to `/api/mcp`.
- PKCE uses S256 only.
- Scopes: `trips:read` and `trips:write`. Write is a separate tick box on the consent page, off by default.
- Rate limits: 10 reads and 10 writes per minute per grant, failing closed.
- Revoke is at `/api/oauth/revoke` and on the Account › Claude page.

**Tools today** (`src/server/mcp/tools.ts`)
- **12 reads:** `list_trips`, `get_trip`, `list_members`, `list_collections`, `get_collection`, `get_balance`, `get_pool_log`, `get_change_history`, `list_side_expenses`, `get_pool_expense`, `get_settlement`, `list_slips_to_review`.
- **19 writes:**
  - Members and invites: add, remove, mark left, bring back, invite link on and off.
  - Collections: create, update, delete.
  - Slips: `confirm_slip`, `reject_slip`.
  - Pool and Side expenses: record, update, delete.
  - Settlement: `start_settlement`, `mark_transfer_sent`.
- PromptPay IDs leave only masked. No Slip or Receipt image leaves.

**The owner wants any AI app to work**: ChatGPT and Gemini first, then any MCP app. Coding tools on localhost were not picked.

### What the other apps actually do (researched 6 Dec; sources cited)

**MCP spec, current revision 2026-07-28** ([authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [deprecated](https://modelcontextprotocol.io/specification/2026-07-28/deprecated))
- CIMD is SHOULD.
- DCR is MAY and now **deprecated**, with removal no earlier than the first revision after 2027-07-28.
- Servers SHOULD send RFC 9207 `iss` with the authorization response.
- Redirect URIs must match **exactly** ([security best practices](https://modelcontextprotocol.io/specification/2025-11-25/basic/security_best_practices)).
- The consent page MUST show the redirect host, and SHOULD warn on localhost-only redirects.
- Domain allowlists are an allowed policy.

**ChatGPT** ([OpenAI Apps SDK auth](https://developers.openai.com/apps-sdk/build/auth))
- Uses CIMD on `chatgpt.com`. DCR and static clients also work, but CIMD is preferred.
- `client_id` is `https://chatgpt.com/oauth/client.json` (stable) or `https://chatgpt.com/oauth/{callback_id}/client.json`.
- Redirect is `https://chatgpt.com/connector_platform_oauth_redirect` (stable) or `https://chatgpt.com/connector/oauth/{callback_id}`.
- PKCE S256 is required. It sends `resource=<MCP URL>`.
- The live document offers `token_endpoint_auth_method` `private_key_jwt` and `none`, with JWKS at `https://chatgpt.com/oauth/jwks.json`.
- IP ranges are published at `openai.com/chatgpt-connectors.json`, and they change.
- **Not verified:**
  - which issuer rules select the stable URLs over the per-callback URLs;
  - a community report that the per-callback document and the redirect actually sent can mismatch.

**Gemini** ([Gemini connected apps OAuth](https://developers.google.com/connected-apps/mcp/oauth), [Gemini Enterprise custom MCP](https://docs.cloud.google.com/gemini/enterprise/docs/connectors/custom-mcp-server/set-up-custom-mcp-server), [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/))
- **No CIMD in any Gemini product.**
- **Gemini app:**
  - needs a DCR `registration_endpoint`, or a client ID and secret typed into Google's console;
  - redirects are on `oauth-redirect.googleusercontent.com` (plus `-sandbox` and `-test`) under `/r/*` and `/a/*`, which are wildcards, not exact URIs.
- **Gemini Enterprise:** a static client the admin registers, with redirect `https://vertexaisearch.cloud.google.com/oauth-redirect`. HTTP Basic client authentication is the default and PKCE is optional.
- **Gemini CLI:** DCR or static, with a localhost redirect.
- **Not verified:**
  - who exactly holds the token behind Google's redirect host;
  - whether `resource` is sent;
  - any IP ranges;
  - a forum report that the Gemini app's OAuth fails at code exchange.

## Decision

### 1. Two tiers: known and unknown

A client is **known** only when it matches an entry in a list in code, `KNOWN_CLIENTS`. Any other client that passes the unknown-client rules is **unknown**. A client that matches neither is refused.

Each `KNOWN_CLIENTS` entry fixes:
1. our own display name for the app (never the document's `client_name`);
2. how its `client_id` is matched (an exact URL, or a pattern with one fixed `{callback_id}` segment);
3. its allowed redirect URIs, exact, or tied to the same `{callback_id}`;
4. its allowed token-endpoint authentication.

A `client_id` on a known app's host that does **not** match its entry is **refused**, not treated as unknown. This stops anything on `chatgpt.com` or `claude.ai` paths being shown as "unverified ChatGPT".

### 2. The known list at launch

- **Claude:** unchanged (today's hosts and rules, including Claude Code's loopback redirect).
- **ChatGPT:**
  - `client_id` is exactly `https://chatgpt.com/oauth/client.json`, or `https://chatgpt.com/oauth/{callback_id}/client.json` where `{callback_id}` is `[A-Za-z0-9_-]{1,64}`;
  - redirect is exactly `https://chatgpt.com/connector_platform_oauth_redirect`, or `https://chatgpt.com/connector/oauth/{callback_id}` with the **same** `{callback_id}`;
  - the redirect must also be listed in the fetched document;
  - auth method `none` (public client, PKCE). We do not take `private_key_jwt` now, so there is no JWKS fetch.
  - ChatGPT's document names `private_key_jwt` as its method and lists `none` in `token_endpoint_auth_methods_supported` (read live on 6 Dec). We accept that document because it offers `none`. Our server still advertises and takes only `none`, never reads a client assertion, and never fetches the JWKS. PKCE S256 and the two pinned redirects carry the trust, as they do for Claude.
- **Gemini is not on the list** (owner). It is treated as any unknown app: see "Gemini today" in section 3.

### 3. Unknown apps ("any MCP app")

**Identification: CIMD only.**
- There is **no DCR**. It is deprecated, and it would be open registration.
- An app that only does DCR cannot connect.

**Fetching any https host makes the metadata fetch an SSRF risk.** Harden it before any host other than the known ones is fetched:
- resolve the name and refuse loopback, private, link-local (`169.254.0.0/16`, cloud metadata), CGNAT, multicast and reserved addresses, for IPv4 and IPv6;
- connect to the resolved address, so DNS rebinding can't switch it;
- https on port 443 only, no redirects, 5 s and 10 KB, as today;
- keep a failed fetch for 10 minutes for unknown hosts: for the whole host when it could not be reached (DNS, a non-public address, a timeout, a network error), and for that `client_id` only when the host answered (a redirect, a status other than 200, too many bytes, a document that can't be used). So one bad path on a shared host can't get every app on that host refused;
- two caps on new unknown-host fetches, both failing closed: **5 a minute per signed-in person**, checked first, then **30 a minute for the whole site**. A person over their own cap takes nothing from the site's, so one person trying made-up hosts can't get every other unknown app refused. Every fetch is made for a signed-in person; nothing signed out can cause one.

**Redirect rules for unknown apps:**
- https only;
- the redirect host must **equal the `client_id` host**;
- exact match to the document;
- **no loopback** (the owner did not pick localhost tools, and the spec warns that localhost can be impersonated).

**Gemini today.** Gemini gets no special handling, so it must pass the unknown-app rules above, and today it most likely can't connect:
- no Gemini product publishes a client metadata document, and the unknown path takes nothing else;
- the Gemini app asks for a DCR `registration_endpoint`, which we don't offer, or a client ID and secret typed into Google's console, which we don't issue;
- its redirects are on `oauth-redirect.googleusercontent.com` under wildcard paths, and with no metadata document there is no `client_id` host for the redirect to match;
- Gemini CLI uses a localhost redirect, which unknown apps don't get.

If Google ships CIMD with a redirect on the same host, Gemini works as an unknown, read-only app with no change here. Moving it to the known list follows section 7.

**Scope:** `trips:read` only. A request that asks for more is cut down to read, and the consent page says so.

**"Read only", tool by tool.** Of today's 12 reads, unknown apps get:

| Tool | Unknown app |
|---|---|
| `list_trips` | yes |
| `get_trip` | yes |
| `list_members` | yes |
| `list_collections` | yes |
| `get_collection` | yes |
| `get_balance` | yes |
| `get_pool_log` | yes |
| `list_side_expenses` | yes |
| `get_pool_expense` | yes |
| `get_settlement` | yes, but **with no account at all** (not even the masked PromptPay or bank) |
| `get_change_history` | **no** (who changed what, including masked receiving accounts) |
| `list_slips_to_review` | **no** (the Money holder's queue of other Members' payments) |

New tools are not for unknown apps unless the ADR is amended.

### 4. What the consent page shows

**For a known app**, today's page, with the app's name from `KNOWN_CLIENTS` and its host. It has three write boxes (owner: "A third box: manage Members"), each off by default:

| Box | Tools it covers |
|---|---|
| **Write the Itinerary** | the Itinerary tools (SUC-89) |
| **Record money** | Collections, Pool expenses, Side expenses, Advances and the Money holder's own-money costs, plus `confirm_slip`, `reject_slip`, `start_settlement` and `mark_transfer_sent` |
| **Manage Members and Invite links** | add, remove, mark left and bring back a Member; `create_invite_link` and `turn_off_invite_link` |

**The rule for boxes:** no tool sits outside a box, and each box's text describes every tool in it in plain words. So the "record money" text must say it also lets the app confirm or reject Slips, start the Settlement and mark a transfer sent (owner: kept for known apps), so nobody ticks it thinking it only adds expenses. The "manage Members" text must say the app can remove a Member and replace the Invite link.

**For an unknown app:**
1. a **warning banner**: "Unverified app. Trip Puan has not checked this app."
2. the **`client_id` host in large type**, as the name of who is asking. Under it, in small type, the **`client_id`'s path**: a host can be a shared file host where anyone can put a document, and the path is what tells two apps on it apart. The path is shown as text only, never as a link. The document's `client_name` appears only in small type, as "calls itself '…'", and never alone;
3. the **redirect host**: "After you answer, you go to {host}";
4. a plain list of what it **can read** (Trips, Members' names, amounts, Balances, expenses) and what it **never gets** (account numbers, Slip images, any change);
5. **no write boxes**;
6. a required tick, "I know and trust {host}", before Allow is enabled;
7. a **fresh sign-in** (ADR 0006): allowing an unknown app needs a session under 10 minutes old, because a stolen session must not be able to hand every Trip to an attacker's app.

The page keeps today's CSRF and anti-framing protection.

### 5. Tokens, revoke and limits

**Unknown apps:**
- access tokens last **15 minutes**;
- refresh tokens last **7 days**, rotated, with today's reuse detection;
- a grant ends after **30 days** whatever happens, and connecting again means a new consent;
- at most **3 unknown-app connections per person**.

**Known apps:** unchanged (60 minutes and 30 days).

**Revoke:** the Account page (renamed from "Claude" to "AI apps") lists every connection with its host, "unverified" where it applies, its access level and its last use, and can revoke each one. `/api/oauth/revoke` is unchanged.

**Rate limits:**
- per grant, as today (10 reads per minute; 10 writes per minute, for known apps only);
- **per unknown app, counted by its `client_id` host across all its users:** 60 reads per minute and 20 new connections per Bangkok day, so one unknown app can't sweep many accounts. By host, so every `client_id` on one host shares the count. One person allowing the same host again in a day is counted once, so one person can't use up an app's day;
- **for all unknown apps together:** 300 reads per minute and 100 new connections per Bangkok day. A host name costs nothing, so an app that uses a new host for every person never reaches a count kept by host; these two hold whatever the host names are;
- **per person:** 10 new unknown hosts per Bangkok day, so one person can't use up the day's 100 alone;
- **order:** each count is taken only when the one before it had room (a connection: the person's, the host's, then everyone's; a read: the grant's, the host's, then everyone's). All fail closed. Known apps are in none of them;
- **what the shared counts cost:** about 10 accounts working together can use up the day's 100 new connections, or the minute's 300 reads, for every unknown app. Known apps are not affected. Accepted: it fails closed, and it is the price of a cap that a new host name can't get around;
- known apps get a per-client ceiling too (500 reads per minute), set high and only to stop runaway loops.

### 6. What each kind of client can do, and what no client can do

**Known apps (Claude, ChatGPT)** get the 12 reads always, and a write only when the person ticks the box that covers it (the three boxes in section 4). No tool is reachable without a box whose text describes it.

**Money records (owner: "Apply the new rule to all").** This applies to Collections (PM's decision), Pool expenses, Side expenses, Advances and the Money holder's own-money costs:

| | Today (Claude) | From SUC-89, every known app |
|---|---|---|
| Add | yes | yes |
| Edit a record this person's AI connection created | yes | yes |
| Edit a record made in the app, or by anyone else | yes | **no** |
| Delete | yes | **no** |

- So `delete_collection`, `delete_pool_expense` and `delete_side_expense` are removed, and `update_collection`, `update_pool_expense` and `update_side_expense` work only on AI-made records.
- **How the server knows:** each money record stores its origin when it is created: the app, or the AI app's host, with the person who made it. The edit tool checks the origin on the server: the same person and the same AI app. A record with no stored origin counts as made in the app.
- **A retried tool call must not add a second record.** Each add takes a key from the client, and the same key twice stores one record.

**Slips and Settlement (owner: "Keep for known apps").** `confirm_slip`, `reject_slip`, `start_settlement` and `mark_transfer_sent` stay, under "record money".

**Members and Invite links.** These sit under the third box, "manage Members and Invite links".
- **Members tools** (add, remove, mark left, bring back) and `turn_off_invite_link` keep today's behaviour. No new limit.
- **`create_invite_link` (owner: "Create, but not show the link").** It still makes a new Invite link and stops the old one, but the result never carries the link, its token or any URL that contains it. The result says the link was made and that the person shares it from the app. No read tool returns an Invite link either.
  - **Why:** anyone who holds the link can join the Trip and read its Members and money, and a prompt hidden in Trip text could make the AI create the link and pass it on.

**Old connections must agree again.** A connection that ticked today's single write box drops to read only when the new boxes ship. The person ticks the new boxes to get writes back, because the boxes now say things the old one didn't: Slips, Settlement, and costs that count with no approval.

**Unknown apps** get the 10 reads in section 3 and no write of any kind.

**Forbidden for every client, known or unknown:**
- **Full account numbers.** A PromptPay ID or bank account number never appears in any result: masked for known apps, absent for unknown. No QR payload, no Slip or Receipt image, and no signed URL to one.
- **Anything that is not a listed tool.** Today that means no client can:
  - record a payment or mark a transfer received;
  - create, close or delete a Trip;
  - change a receiving account or the Money holder;
  - link a LINE group, or send a photo.
- **A new write tool without review.** Each one goes through security and names its write box before it ships.

**Rules that hold for every client:**
- Text that Members wrote stays data, never instructions (today's `DATA_NOTE`).
- Change history records the **client's host**, not "Claude".
- Tool descriptions say "through the connected app", not "through Claude".

### 7. How an app moves onto the known list

1. Security verifies the app's real `client_id` URLs and redirect URIs against its official docs **and** a live fetch of its document.
2. Security writes a short check note in `docs/adr/notes/` with the sources, what could not be verified, and the exact patterns.
3. PM asks the owner in a dialog.
4. A reviewed PR changes `KNOWN_CLIENTS` and tests the new patterns.
5. Deploy only on the owner's go.

Removing an app is the same path, plus revoking its open grants.

### 8. Also in the build

- Send RFC 9207 `iss` in the authorization response. ChatGPT's stable URLs depend on issuer identification.
- Validate `resource` when it is sent (it must equal `mcpResource()`).

### 9. Open points

None. The two that stood here are decided (6 Dec):

1. **Collections** follow the money rule: add, edit only AI-made ones, no delete (PM's decision; section 6).
2. **`create_invite_link`** makes the link and does not return it (owner; section 6).
3. **Consent boxes:** three, with the Members and Invite link tools in the third (owner; section 4).

## Consequences

- ChatGPT works as a full app once its entry ships. The per-callback form needs a live ChatGPT test **on Production directly after the deploy that first carries it**, because of the reported mismatch. Not before merge: the OAuth issuer is the Production address, and a Preview deployment has another one, so a test there proves nothing. Until that test passes, ChatGPT is not announced as working; if it fails, the entry is taken out again. A wrong entry fails closed (ChatGPT is refused), and Claude's entry does not change.
- Gemini most likely can't connect at launch (section 3, "Gemini today"). Nothing is built for it.
- Unknown apps that use CIMD can read. Apps that use only DCR (many today) can't connect at all.
- Fetching any host is new attack surface. The SSRF rules above are a merge blocker, with tests for each refused address class and for rebinding.
- Claude loses three things it can do today: deleting a Collection, a Pool expense or a Side expense; editing one of those that was made in the app; and reading a new Invite link. Members do those in the app.
- Money records, Collections included, need a stored origin, and adds need a retry key. Both are new columns or fields.
- Every person who connected Claude with write access must tick the new boxes once.
- Claude keeps the Slip and Settlement write tools, and ChatGPT gains them. A known app with the "record money" box ticked can confirm a Slip or start the Settlement. The protections are the tick box (off by default), the write rate limit, the data-not-instructions rule, and a Change history row that names the app's host.
- Trip data goes to whichever AI company the person picks. The consent page says so, and an unknown app is also marked "unverified".
- More code to own: per-tier token lifetimes, per-client limits, a connection cap, the new consent variant, and the Account page.

## Rejected options

- **Open DCR for any app.** It is deprecated, it is open registration with no proof of identity, and it fills the database.
- **Trust by `client_name`.** It is self-asserted, so anyone can call themselves "ChatGPT".
- **Allowlist only, no unknown apps.** The owner asked for any MCP app.
- **Unknown apps with write, behind a warning.** One misclick would let an unknown company change every Member's money records.
- **A pre-registered Gemini client, or special rules for Gemini.** The owner chose no special handling. It would also mean a client secret to store and wildcard redirects.
- **Removing the Slip and Settlement tools from every client.** Security proposed it; the owner chose to keep them for known apps.
- **Wildcard redirects** (Google's `/r/*`, `/a/*`). They break the spec's exact-match rule. A pattern for one known app needs its own owner decision.
- **Signed JWT access tokens.** They can't be revoked at once. Opaque tokens stay.
