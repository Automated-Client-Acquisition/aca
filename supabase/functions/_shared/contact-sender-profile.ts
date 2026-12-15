/**
 * Fills in a messaging contact's name, avatar and profile link from what the provider knows about
 * the sender. Used when a Unipile v2 DM created a contact without a picture (LinkedIn) or named after
 * its numeric id (Instagram).
 *
 * Only fills gaps: a display name is replaced only while it is still a numeric platform id, and an avatar
 * or Instagram URL only while empty, so nothing a user edited is overwritten.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';

export interface SenderProfile {
  name: string | null;
  handle: string | null;
  avatar: string | null;
  instagramUrl: string | null;
  linkedinUrl?: string | null;
}

export async function backfillSenderProfile(
  supabase: SupabaseClient,
  contactId: string,
  platformUserId: string,
  channel: string,
  profile: SenderProfile,
): Promise<boolean> {
  const { data: contact } = await supabase
    .from('crm_contacts')
    .select('display_name, avatar_url, instagram_url, linkedin_url')
    .eq('id', contactId)
    .maybeSingle();
  if (!contact) return false;

  const update: Record<string, unknown> = {};
  const name = profile.name ?? profile.handle;
  // Placeholder names are a numeric platform id: the chat id, or the profile id older contacts got.
  const placeholder = !contact.display_name || contact.display_name === platformUserId || /^[0-9]+$/.test(contact.display_name);
  if (name && placeholder) update.display_name = name;
  if (profile.avatar && !contact.avatar_url) update.avatar_url = profile.avatar;
  if (profile.instagramUrl && !contact.instagram_url) update.instagram_url = profile.instagramUrl;
  // linkedin_url is a generated column: write its source.
  if (profile.linkedinUrl && !contact.linkedin_url) update.primary_linkedin_url = profile.linkedinUrl;

  if (Object.keys(update).length > 0) {
    const { error } = await supabase.from('crm_contacts').update(update).eq('id', contactId);
    if (error) {
      console.error(`[sender-profile] Contact ${contactId} update failed:`, error.message);
      return false;
    }
  }

  // The identity's username is shown as the handle; it was saved as the numeric id too.
  const identityUpdate: Record<string, unknown> = {};
  if (profile.handle) identityUpdate.platform_username = profile.handle;
  if (profile.avatar) identityUpdate.platform_avatar_url = profile.avatar;
  if (Object.keys(identityUpdate).length > 0) {
    await supabase
      .from('crm_contact_identities')
      .update(identityUpdate)
      .eq('contact_id', contactId)
      .eq('channel', channel);
  }

  return Object.keys(update).length > 0;
}
