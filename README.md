<p align="center">
  <a href="https://www.automatedclientacquisition.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
      <img src=".github/assets/logo-light.svg" alt="ACA" width="150">
    </picture>
  </a>
</p>

<p align="center">
  <img src=".github/assets/hero.png" alt="Outbound and inbound on every channel, run from one place." width="820">
</p>

<p align="center">
  Clay-style enrichment tables, buying signals, AI agents &amp; workflows, cold email, LinkedIn, one inbox and content in a single workspace.<br>
  It replaces Clay, Instantly, HeyReach and Gojiberry. Run it yourself for free, or let us host it for $67 a month.
</p>

<p align="center">
  <a href="https://www.automatedclientacquisition.com/get-started"><b>Try the hosted version</b></a> ·
  <a href="#install">Install</a> ·
  <a href="https://www.automatedclientacquisition.com">Website</a> ·
  <a href="https://www.automatedclientacquisition.com/developers">API</a> ·
  <a href="https://github.com/seguelaCedric/aca-cli">CLI</a> ·
  <a href="https://github.com/seguelaCedric/n8n-nodes-aca">n8n node</a>
</p>

<p align="center">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-263b32" alt="License: FSL-1.1-ALv2"></a>
  <a href="https://www.automatedclientacquisition.com/pricing"><img src="https://img.shields.io/badge/hosted-%2467%2Fmonth-f2c351" alt="Hosted: $67/month"></a>
</p>

## Contribute to ACA

[Pick a first issue](https://github.com/Automated-Client-Acquisition/aca/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) to improve CSV imports, calendar accessibility or self-hosting docs. Comment on the issue to let others know you're working on it.

[Contribution guide](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributors](#contributors)

## Four subscriptions, one workspace

Most outbound teams pay for a data-enrichment table, a cold email tool, a LinkedIn tool and a
buying-signal tool, then glue them together with CSVs and webhooks. ACA runs all four on the same
contact record, so the table that found and enriched a lead, the buying signal, the LinkedIn
touch, the email follow-up and the reply all sit in one place.

| You pay for | To do | Their price | In ACA |
|---|---|---|---|
| **Clay** | Lead tables, enrichment waterfalls, AI research columns, webhooks | Starts at $149/mo (Starter) to $349/mo+ (Explorer) | **ACA Tables**: Clay-style grid with runnable AI web-research columns, people &amp; company finders, HTTP/API imports, inbound webhooks, auto-run rules and direct routing to outreach |
| **Instantly** | Cold email: sequences, mailbox rotation, warmup, a shared inbox | $47/mo for 5,000 emails, $97/mo for 125,000 | Email sequences with sender groups &amp; mailbox rotation, a warmup network that checks inbox placement, and one inbox for every reply |
| **HeyReach** | LinkedIn outreach from several accounts | $79 per LinkedIn sender per month | LinkedIn campaigns (connection requests, messages, InMail) across your connected accounts, with email steps in the same workflow |
| **Gojiberry** | Finding warm leads from buying signals | $99 per user per month, plus $59 per extra AI agent | Scheduled signal tables (hiring, funding, acquisitions, leadership changes, growth) and people engaging with your or a competitor's posts, qualified with AI |

A team of three, each with their own LinkedIn account, enriching leads and sending 20,000 cold
emails a month, pays **$780–$980+ a month** across those four tools (Clay $149–$349, Instantly $97,
HeyReach 3 × $79, Gojiberry 3 × $99). Add a fourth person and the bill grows again. ACA is
**$67 a month hosted** or **$0 on your own servers**, with unlimited seats and no per-sender
platform fee.

<sub>Prices from each vendor's pricing page, monthly billing; Gojiberry's per-user price is from its
[pricing guide](https://help.gojiberry.ai/en/articles/12960396-gojiberry-pricing-explained).
With any of these tools, including ACA, you still pay for your mailboxes and domains, your AI
model usage (or your own Claude / Gemini runner), enrichment providers (BlitzAPI, GetLeads,
QuickEnrich, Oxylabs) and the provider that connects LinkedIn, WhatsApp and Telegram accounts
(Unipile). ACA adds no markup on any of them.</sub>

## What's inside

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>ACA Tables (Clay-style enrichment &amp; signals)</h3>
      <p>Build lead tables from buying signals, people &amp; company finders, paginated APIs,
      inbound webhooks or CSVs. Add runnable AI web-research columns, waterfall enrichment
      (BlitzAPI, GetLeads, QuickEnrich, Oxylabs), rule-builder filters and auto-run, then route
      qualifying rows straight into sequences, campaigns or workflows.</p>
      <img src=".github/assets/aca-tables.png" alt="ACA Tables with buying signals, enrichment, AI research, ICP fit and routing to outreach">
    </td>
    <td width="50%" valign="top">
      <h3>Workflows &amp; AI agents</h3>
      <p>Combine triggers (qualifying table rows, LinkedIn keyword comments, positive replies) with
      reusable AI agents, plain-language <em>If ICP Fit</em> branches, multi-channel outreach and
      CRM actions on one visual graph. Run AI steps on OpenRouter or your own Claude or Gemini
      subscription runner.</p>
      <img src=".github/assets/ai-agents-workflows.png" alt="Visual workflow graph with If ICP Fit branching, AI agents and CRM deal creation">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Cold email sequences</h3>
      <p>Write emails from your offer with AI, set the delays, and let the sequence follow up. It
      stops when someone replies, pauses on out-of-office, and rotates sends across healthy
      mailboxes within each one's daily limit.</p>
      <img src=".github/assets/email-sequences.png" alt="Cold email sequence with three steps and mailbox rotation">
    </td>
    <td width="50%" valign="top">
      <h3>LinkedIn campaigns</h3>
      <p>Connection requests, messages and InMail, with branches for accepted invitations and
      replies. Switch a lead to email when LinkedIn goes quiet, and spread the work across
      several connected accounts.</p>
      <img src=".github/assets/linkedin-campaigns.png" alt="LinkedIn campaign that falls back to email">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Mailboxes and warmup</h3>
      <p>Set up Microsoft 365 mailboxes with SPF, DKIM and DMARC, or connect any SMTP and IMAP
      inbox. The warmup network sends between real mailboxes, checks whether each message landed
      in the inbox or spam, and moves it out of spam when it didn't.</p>
      <img src=".github/assets/email-infrastructure.png" alt="Mailboxes on a Microsoft 365 tenant with sending limits">
    </td>
    <td width="50%" valign="top">
      <h3>Lead magnets from comments</h3>
      <p>Post on LinkedIn and ask people to comment a keyword. ACA reads the comments, sends the
      lead magnet by DM, captures the email address and starts a follow-up sequence.</p>
      <img src=".github/assets/lead-magnets.png" alt="Lead magnet sent by DM to everyone who commented a keyword">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Content &amp; Creative Strategist</h3>
      <p>Scan Meta Ads, SaaS ad libraries and LinkedIn winners into structured angles, hooks and
      visual concepts. Turn one idea into a post, carousel or short video, and schedule across
      LinkedIn, Instagram, Facebook, TikTok, YouTube, Google Business, Threads, Pinterest and X
      (with your own Zernio key) on one calendar with autopilots and analytics.</p>
      <img src=".github/assets/content-farming.png" alt="One idea turned into a post, a carousel and a short video">
    </td>
    <td width="50%" valign="top">
      <h3>Also in the box</h3>
      <ul>
        <li>Unified inbox for LinkedIn, email, WhatsApp, Telegram and SMS, with scheduled replies, intent corrections, AI reply drafts and direct CRM deal creation</li>
        <li>Audiences with dynamic segments, editable person &amp; company records, deals pipeline and reports</li>
        <li>Lead sourcing via ACA Tables: People &amp; Company Finders, VC portfolio referrals, Apify post engagement, HTTP/API imports, webhooks and CSV</li>
        <li>Suppression list, unsubscribe &amp; bounce handling, hacked-mailbox phishing detection and sends that stop on reply</li>
        <li>Managed Meta lead campaigns &amp; Page comment workflows, plus Twilio SMS &amp; WhatsApp onboarding</li>
        <li>REST API, CLI, MCP server and n8n node, so Claude, Codex or your own agents can run tables, campaigns and posts</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center"><sub>Screens from an example workspace with sample data.</sub></p>

## Test a migration with sample data

Use [Stack Check](https://aca-stack.cedric-a4c.workers.dev/?via=github) to compare both setups, including any
subscriptions you keep, API costs and one-time migration work. The figures stay in your browser.

1. Download the [fictional CSV](https://aca-stack.cedric-a4c.workers.dev/sample.csv). The ten rows include a duplicate ID,
   an excluded company and a missing domain. Use an isolated test table with automations off.
2. Ask your assistant to flag those exceptions and return a review table without sending anything.
   Expect seven remaining unique rows with domains. All domains are examples.
3. Check one workflow before switching. Try the [enrichment checklist](https://aca-stack.cedric-a4c.workers.dev/from/clay?via=github),
   [email stop rules](https://aca-stack.cedric-a4c.workers.dev/from/instantly?via=github) or
   [LinkedIn handoff](https://aca-stack.cedric-a4c.workers.dev/from/heyreach?via=github).

## Self-hosted or hosted

Same product, same code. Pick who runs the servers.

| | Self-hosted | Hosted |
|---|---|---|
| **Price** | $0 | $67/month or $490/year |
| **Seats, leads, campaigns** | Unlimited | Unlimited |
| **Database, servers, workers** | Yours (Supabase plus Docker or Fly) | Ours |
| **Updates** | Pull from this repo | Automatic |
| **AI and channel providers** | Your own keys | Your own keys, no markup |
| **Warmup network** | Through the ACA Network API | In the app |
| **Microsoft 365 tenants** | Through the ACA Network API (coming next) | In the app, $9.70 per tenant per month |
| **Support** | Community | From the ACA team |
| **Best for** | Developers and high-volume senders | Founders, teams and agencies who want it running today |

**[Start on the hosted version](https://www.automatedclientacquisition.com/get-started)**: build a
free preview from your website first, no account needed.

## Install

### Hosted, in a few minutes

1. Open [automatedclientacquisition.com/get-started](https://www.automatedclientacquisition.com/get-started)
   and enter your website. ACA drafts your buyer profile, a first email and content before you
   create an account.
2. Create your workspace.
3. Connect your senders: LinkedIn under **Settings → LinkedIn & social**, email under
   **Settings → Mailboxes** (Microsoft 365, Google, or any SMTP and IMAP inbox).

### Connect your AI agent (MCP)

ACA has a remote MCP server, so Claude, Codex, Cursor and other agents can find leads, build
campaigns and answer replies in your workspace. You sign in with OAuth; there is no API key to
paste.

**Claude (claude.ai or Claude Desktop):** Settings → Connectors → Add custom connector. Name it
ACA, use this URL, then click Connect and sign in.

```text
https://mcp.automatedclientacquisition.com/mcp
```

**Claude Code:**

```bash
claude plugin marketplace add seguelaCedric/automated-client-acquisition-plugins
claude plugin install automated-client-acquisition@automated-client-acquisition
```

**Cursor:** Settings → MCP → Add new MCP server:

```json
{
  "mcpServers": {
    "aca": {
      "type": "http",
      "url": "https://mcp.automatedclientacquisition.com/mcp"
    }
  }
}
```

Setup for Codex, OpenClaw and other clients is on the [MCP page](https://www.automatedclientacquisition.com/mcp).

### CLI

Create a token under [Settings → CLI Tokens](https://www.automatedclientacquisition.com/settings/tokens), then:

```bash
npm install -g @seguelac/aca-cli
aca login --token aca_your_token
aca campaign ls
```

Every command takes `--json` for scripts and agents. See [aca-cli](https://github.com/seguelaCedric/aca-cli).

### n8n

On n8n Cloud: Settings → Community nodes → Install, then enter `n8n-nodes-aca`. On your own n8n,
run `npm install n8n-nodes-aca` and restart it. Add an **ACA API** credential with a token from
Settings → CLI Tokens.

### REST API

The same token works on every `/v1` endpoint ([reference](https://www.automatedclientacquisition.com/developers)):

```bash
curl https://api.automatedclientacquisition.com/v1/lists \
  -H "Authorization: Bearer $ACA_TOKEN"
```

### Self-hosting

Clone, create the database from one baseline migration, deploy the edge functions, then start the
app and the background workers with Docker Compose. The full guide is
[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md). You'll need:

- Node.js 22, Docker and the Supabase CLI
- A Supabase project, on Supabase Cloud or self-hosted with Docker
- A machine with Docker (or a Fly.io account) for the workers: sending, inbox sync, rendering
- Your own provider keys: an AI provider such as OpenRouter, and a Unipile account for LinkedIn,
  WhatsApp and Telegram
- A domain for the app

```bash
git clone https://github.com/Automated-Client-Acquisition/aca.git && cd aca
npm ci && cp .env.example .env
supabase link --project-ref <ref> && supabase db push
docker compose --profile outreach up -d
```

Self-hosting is supported by the community, through GitHub discussions and issues. ACA Cloud
includes support from the team. Before you send, read the [acceptable use policy](ACCEPTABLE_USE.md).

### ACA Network

Some things can't be self-hosted because they rely on shared infrastructure: the warmup network
(the more mailboxes join, the better it works for everyone) and Microsoft 365 tenants. A
self-hosted install uses them through the
[ACA Network API](https://www.automatedclientacquisition.com/developers) with an approved account:
bring your own mailboxes into warmup today, with tenant and mailbox ordering next.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; your first pull
request asks you to sign the [CLA](CLA.md). Report security problems privately, as described in
[SECURITY.md](SECURITY.md).

## Contributors

Thanks to [@seguelaCedric](https://github.com/seguelaCedric) for maintaining ACA and to everyone testing self-hosted installs and reporting problems. Meet the [people whose changes have shipped](https://github.com/Automated-Client-Acquisition/aca/graphs/contributors).

## License

ACA is released under the [Functional Source License, Version 1.1, ALv2 Future
License](LICENSE.md) (FSL-1.1-ALv2).

- You can self-host it, change it, and use it to run your own business and your clients'
  campaigns, agencies included.
- You can't sell it, or a modified copy, as a product or hosted service that competes with ACA.
- Every version becomes Apache 2.0 two years after we release it.

We chose FSL so the code can stay public without someone repackaging it as their own SaaS.

## Trademarks

The license does not cover the "ACA" and "Automated Client Acquisition" names or logo. A fork must
use its own name and branding.

## Related

- [aca-cli](https://github.com/seguelaCedric/aca-cli): manage leads, lists, campaigns and the inbox from the terminal
- [n8n-nodes-aca](https://github.com/seguelaCedric/n8n-nodes-aca): ACA actions and triggers in n8n
- [API reference](https://www.automatedclientacquisition.com/developers): every `/v1` endpoint
