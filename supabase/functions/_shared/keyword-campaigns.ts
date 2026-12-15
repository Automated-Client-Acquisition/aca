/**
 * Comment keywords on scheduled posts ("Comment "MAILBOX" below") only work when a lead
 * magnet campaign (unipile_campaigns) watches that keyword on the account the post goes out
 * on. Posts are written by agents that never see the campaigns, so a filled slot can promise
 * a DM nobody sends (2026-12-02: two Big Money Genius posts went out with dead keywords).
 *
 * ensureKeywordCampaigns runs when a slot is filled. For each keyword in the caption and each
 * Instagram/LinkedIn account of the slot it finds the account's DM sender (unipile_accounts) and
 * a campaign with that keyword on it. Missing one, it copies the org's newest active campaign
 * for the same keyword (DM text, link, chatbot, knowledge docs) onto that sender, watching the
 * sender's new posts. What it can't fix comes back as warnings for the draft.
 */

// deno-lint-ignore no-explicit-any
type SupabaseLike = any;

export interface SlotAccount { id: string; platform: string; name?: string | null; username?: string | null }
export interface KeywordCampaignResult { created: string[]; warnings: string[] }

const DM_PROVIDER: Record<string, string> = { instagram: 'INSTAGRAM', linkedin: 'LINKEDIN' };

/** Keywords a caption asks people to comment: `Comment "MAILBOX"`, `COMMENT “LEAD AGENT”`. */
export function extractCommentKeywords(text: string): string[] {
  const found = new Set<string>();
  const re = /\bcomment\s+["“'‘]([A-Za-z0-9][A-Za-z0-9 &+-]{0,40}?)["”'’]/gi;
  for (const m of text.matchAll(re)) found.add(m[1].trim().toUpperCase());
  return [...found];
}

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const keywordsOf = (c: { trigger_keywords?: string | null }) =>
  String(c.trigger_keywords ?? '').split(',').map((k) => k.trim().toUpperCase()).filter(Boolean);

/** The org's DM sender for a publishing account: native LinkedIn ids carry it, others match by handle. */
function senderFor(account: SlotAccount, senders: Array<Record<string, any>>): Record<string, any> | null {
  const provider = DM_PROVIDER[account.platform];
  if (!provider) return null;
  const native = /^unipile:([0-9a-f-]{36}):profile$/.exec(account.id);
  if (native) return senders.find((s) => s.id === native[1]) ?? null;
  const handles = [account.name, account.username].map(norm).filter(Boolean);
  if (!handles.length) return null;
  return senders.find((s) => s.provider === provider &&
    [s.display_name, s.username].map(norm).some((h) => h && handles.includes(h))) ?? null;
}

export async function ensureKeywordCampaigns(
  supabase: SupabaseLike,
  orgId: string,
  accounts: SlotAccount[],
  keywords: string[],
): Promise<KeywordCampaignResult> {
  const result: KeywordCampaignResult = { created: [], warnings: [] };
  const dmAccounts = accounts.filter((a) => DM_PROVIDER[a.platform]);
  if (!keywords.length || !dmAccounts.length) return result;

  const [{ data: senders }, { data: campaigns }] = await Promise.all([
    supabase.from('unipile_accounts').select('id, provider, display_name, username, status')
      .eq('organization_id', orgId).eq('status', 'active'),
    supabase.from('unipile_campaigns').select('*')
      .eq('organization_id', orgId).eq('is_active', true).order('created_at', { ascending: false }),
  ]);
  const live = (campaigns ?? []) as Array<Record<string, any>>;

  for (const account of dmAccounts) {
    const label = account.name || account.username || account.platform;
    const sender = senderFor(account, senders ?? []);
    if (!sender) {
      result.warnings.push(`${label} (${account.platform}) isn't connected for DMs in Settings › Senders, so comments with ${keywords.join(', ')} get no DM.`);
      continue;
    }
    for (const keyword of keywords) {
      if (live.some((c) => c.account_id === sender.id && keywordsOf(c).includes(keyword))) continue;
      const twin = live.find((c) => keywordsOf(c).includes(keyword));
      if (!twin) {
        result.warnings.push(`No lead magnet campaign has the keyword ${keyword} yet: create one so comments on ${label} get a DM.`);
        continue;
      }
      const { id: _id, created_at: _c, updated_at: _u, total_leads: _l, total_dms_sent: _s, total_dms_failed: _f, ...copy } = twin;
      const { data: made, error } = await supabase.from('unipile_campaigns').insert({
        ...copy,
        account_id: sender.id,
        name: `${account.platform === 'instagram' ? 'IG' : 'LI'} · ${keyword}`,
        trigger_keywords: keyword,
        auto_add_posts: true,
        is_active: true,
      }).select('id').single();
      if (error || !made) {
        result.warnings.push(`Could not set up the ${keyword} DM campaign on ${label}: ${error?.message ?? 'unknown error'}`);
        continue;
      }
      await supabase.from('unipile_campaign_auto_accounts').insert({ campaign_id: made.id, account_id: sender.id });
      const { data: docs } = await supabase.from('campaign_knowledge_documents').select('document_id').eq('campaign_id', twin.id);
      if (docs?.length) {
        await supabase.from('campaign_knowledge_documents')
          .insert(docs.map((d: { document_id: string }) => ({ campaign_id: made.id, document_id: d.document_id })));
      }
      live.unshift({ ...copy, id: made.id, account_id: sender.id, trigger_keywords: keyword });
      result.created.push(`${keyword} on ${label}`);
    }
  }
  return result;
}
