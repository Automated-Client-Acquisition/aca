/**
 * Upgrades legacy / missing / clip-art blog images into crisp Carbon & Warm
 * Alabaster editorial product UI figures, and strips low-craft cover URLs so
 * BlogCardArt renders a consistent architectural studio illustration.
 */

export function sanitizeCoverImageUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (
    /\/linkorva\//i.test(url) ||
    /\/content-media\//i.test(url) ||
    /\/blog\/images\//i.test(url)
  ) {
    return undefined;
  }
  return url;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildInlineUiCard(src: string, captionText: string): string {
  const s = src.toLowerCase();
  const safeCaption = captionText
    ? `<figcaption>${escapeHtml(captionText.replace(/\s*[—–]\s*/g, ": "))}</figcaption>`
    : "";

  if (s.includes("app-discovery") || s.includes("app-people")) {
    return `<figure class="aca-inline-ui" aria-label="ACA waterfall enrichment workspace">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>Enrichment Studio · 5-Key BYO Waterfall</span>
          <span class="aca-iui__badge aca-iui__badge--ok">95.2% SMTP Verified · $0 Markup</span>
        </div>
        <div class="aca-iui__table">
          <div class="aca-iui__trow aca-iui__trow--head">
            <span>Decision-Maker</span><span>Waterfall Hit</span><span>ICP</span><span>Verification</span>
          </div>
          <div class="aca-iui__trow">
            <div><strong>Jordan Lee</strong><small>VP Growth · Northstar</small></div>
            <span class="aca-iui__chip">Hit #1 · Primary Key</span>
            <b class="aca-iui__score">96</b>
            <span class="aca-iui__ok">✓ SMTP + SEG Clear</span>
          </div>
          <div class="aca-iui__trow">
            <div><strong>Maya Chen</strong><small>CRO · Brightloop</small></div>
            <span class="aca-iui__chip">Hit #2 · Fallback Key</span>
            <b class="aca-iui__score">94</b>
            <span class="aca-iui__ok">✓ SMTP + SEG Clear</span>
          </div>
          <div class="aca-iui__trow">
            <div><strong>Elena Rostova</strong><small>Head of RevOps · Kestrel</small></div>
            <span class="aca-iui__chip">Hit #3 · Domain Search</span>
            <b class="aca-iui__score">91</b>
            <span class="aca-iui__ok">✓ SMTP + SEG Clear</span>
          </div>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  if (s.includes("app-autopilot") || s.includes("app-content") || s.includes("app-ideas") || s.includes("app-blueprints")) {
    return `<figure class="aca-inline-ui" aria-label="ACA content blueprints and autopilot schedule">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>Content Engine · Brand Voice Autopilot</span>
          <span class="aca-iui__badge aca-iui__badge--ok">Mon–Fri Queue Synced</span>
        </div>
        <div class="aca-iui__list">
          <div class="aca-iui__lrow"><code>Mon 08:30</code><span>Teardown: Why 5 outbound tools cost 4x more than one BYO-key workspace</span><em>Scheduled</em></div>
          <div class="aca-iui__lrow"><code>Wed 09:00</code><span>Framework: Routing SEG-protected prospects from cold email to LinkedIn</span><em>Scheduled</em></div>
          <div class="aca-iui__lrow"><code>Fri 08:45</code><span>Playbook: Turning competitor post reactors into warm booked demos</span><em>Draft Ready</em></div>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  if (s.includes("app-pipeline") || s.includes("app-inbox")) {
    return `<figure class="aca-inline-ui" aria-label="ACA unified multi-channel inbox">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>Unified AI Inbox · Email + LinkedIn Replies</span>
          <span class="aca-iui__badge aca-iui__badge--coral">Sequence Auto-Halted</span>
        </div>
        <div class="aca-iui__thread">
          <div class="aca-iui__thread-head">
            <strong>Jordan Lee · CRO @ Brightloop</strong>
            <span class="aca-iui__badge aca-iui__badge--ok">Booking Intent · Email</span>
          </div>
          <p class="aca-iui__quote">“Yes, open to a 15-minute walkthrough Thursday afternoon. Send over two slots?”</p>
          <div class="aca-iui__draft">
            <span>AI Draft Staged in Your Brand Voice</span>
            <p>“Thursday at 2:00 PM or 4:00 PM EST both work cleanly. Should I send the calendar invite to this address?”</p>
          </div>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  if (s.includes("app-workspaces") || s.includes("app-dashboard")) {
    return `<figure class="aca-inline-ui" aria-label="ACA multi-client agency workspaces">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>Agency Workspaces · Isolated Sender Pools &amp; ICPs</span>
          <span class="aca-iui__badge">$67/mo Unlimited Seats</span>
        </div>
        <div class="aca-iui__stats">
          <div><strong>14</strong><small>Healthy M365 Senders</small></div>
          <div><strong>68.4%</strong><small>Avg Open Rate</small></div>
          <div><strong>11.8%</strong><small>Positive + Total Replies</small></div>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  if (s.includes("linkedin-request-example")) {
    return `<figure class="aca-inline-ui" aria-label="Signal-based LinkedIn connection note example">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>LinkedIn Connection Note · Signal-First Opener</span>
          <span class="aca-iui__badge aca-iui__badge--ok">214 / 300 chars · Zero Pitch</span>
        </div>
        <div class="aca-iui__thread">
          <p class="aca-iui__quote">“Hi Maya, saw Brightloop just opened three AE roles after the Series A announcement. Sharing notes with a few B2B revenue leaders scaling outbound without tripling vendor seats. Glad to connect here.”</p>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  if (s.includes("linkorva") || s.includes("hero-cold-email")) {
    return `<figure class="aca-inline-ui" aria-label="Signal-timed cold email sequence architecture">
      <div class="aca-iui">
        <div class="aca-iui__bar">
          <span class="aca-iui__title"><i class="aca-iui__dot"></i>Signal-Timed Sequence Cadence</span>
          <span class="aca-iui__badge aca-iui__badge--ok">Auto-Stop on Reply or OOO</span>
        </div>
        <div class="aca-iui__steps">
          <div class="aca-iui__step"><span>Day 1</span><strong>Signal Opener</strong><small> Under 65 words · 1 specific trigger</small></div>
          <div class="aca-iui__step"><span>Day 3</span><strong>2-Line Proof Bump</strong><small> Same thread · concrete outcome</small></div>
          <div class="aca-iui__step"><span>Day 7</span><strong>Easy-Out Close</strong><small> Low-friction timing check</small></div>
        </div>
      </div>
      ${safeCaption}
    </figure>`;
  }

  // Default: app-campaigns (multi-channel campaign after enrichment)
  return `<figure class="aca-inline-ui" aria-label="ACA multi-channel campaign studio">
    <div class="aca-iui">
      <div class="aca-iui__bar">
        <span class="aca-iui__title"><i class="aca-iui__dot"></i>Campaign Studio · Enriched Leads → Multi-Channel Sequence</span>
        <span class="aca-iui__badge aca-iui__badge--ok">● Live · 12 Senders Rotating</span>
      </div>
      <div class="aca-iui__steps">
        <div class="aca-iui__step">
          <span>Step 01 · Day 1</span>
          <strong>M365 Cold Email</strong>
          <small>68.4% open · Signal-personalized opener</small>
        </div>
        <div class="aca-iui__step">
          <span>Step 02 · Day 3</span>
          <strong>LinkedIn Connect + Note</strong>
          <small>61.0% accepted · 4 profiles rotating</small>
        </div>
        <div class="aca-iui__step">
          <span>Step 03 · Day 6</span>
          <strong>Contextual Follow-Up</strong>
          <small>11.8% reply · Auto-halts on answer</small>
        </div>
      </div>
    </div>
    ${safeCaption}
  </figure>`;
}

export function upgradeBlogContentImages(html: string): string {
  if (!html) return html;

  // 1. Replace <figure ...>...<img src="(/blog/images/...|...linkorva...)">...</figure>
  let out = html.replace(
    /<figure\b[^>]*>[\s\S]*?<img\b[^>]*\bsrc=["']([^"']*(?:\/blog\/images\/|\/linkorva\/)[^"']*)["'][^>]*>([\s\S]*?)<\/figure>/gi,
    (_full, src: string, tail: string) => {
      const capMatch = tail.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      const rawCap = capMatch ? capMatch[1].replace(/<[^>]+>/g, "").trim() : "";
      return buildInlineUiCard(src, rawCap);
    },
  );

  // 2. Replace any standalone <img src="(/blog/images/...|...linkorva...)" alt="..." /> not inside <figure>
  out = out.replace(
    /<img\b([^>]*)\bsrc=["']([^"']*(?:\/blog\/images\/|\/linkorva\/)[^"']*)["']([^>]*)>/gi,
    (_full, before: string, src: string, after: string) => {
      const attrs = `${before} ${after}`;
      const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
      const rawCap = altMatch ? altMatch[1].trim() : "";
      return buildInlineUiCard(src, rawCap);
    },
  );

  return out;
}
