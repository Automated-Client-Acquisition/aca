/**
 * Who the other person in a 1:1 v2 chat is: handle, name, avatar and profile link. Inbound
 * message webhooks carry only an id for Instagram and no picture for LinkedIn, so the inbox reads
 * the chat (and, when it has to, the profile) to name the contact and show their face.
 *
 * Instagram 1:1 chats carry `name` (the other person's handle) and `user_id`; LinkedIn chats embed
 * `user`. Reading the chat is cheap; the profile read is a LinkedIn profile view, so callers skip
 * contacts that already have an avatar.
 */

import { accountPath, type UnipileV2Client } from './v2-client.ts';

type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? v as Obj : {});

export type ChatUserProvider = 'INSTAGRAM' | 'LINKEDIN';

export interface ChatUserSummary {
  handle: string | null;
  name: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
}

function profileUrlFor(provider: ChatUserProvider, handle: string | null): string | null {
  if (!handle) return null;
  return provider === 'LINKEDIN'
    ? `https://www.linkedin.com/in/${handle}/`
    : `https://www.instagram.com/${handle}/`;
}

/** Reads a v2 User / UserProfile. Null when it carries neither a handle nor a name. */
export function toChatUserSummary(user: unknown, provider: ChatUserProvider = 'INSTAGRAM'): ChatUserSummary | null {
  const u = obj(user);
  const handle = str(u.public_identifier) ?? str(u.username);
  const name = str(u.display_name) ?? str(u.name) ??
    ([str(u.first_name), str(u.last_name)].filter(Boolean).join(' ') || null);
  if (!handle && !name) return null;
  return {
    handle,
    name,
    avatarUrl: str(u.public_picture_url) ?? str(u.profile_picture_url) ?? str(u.picture_url),
    profileUrl: str(u.profile_url) ?? str(u.public_profile_url) ?? profileUrlFor(provider, handle),
  };
}

export async function fetchChatUser(
  client: UnipileV2Client,
  accountId: string,
  chatId: string,
  provider: ChatUserProvider,
  userId?: string | null,
): Promise<ChatUserSummary | null> {
  let fromChat: ChatUserSummary | null = null;
  let chatName: string | null = null;
  try {
    const chat = await client.get<Obj>(accountPath(accountId, `/chats/${encodeURIComponent(chatId)}`));
    fromChat = toChatUserSummary(chat?.user, provider);
    if (fromChat?.avatarUrl) return fromChat;
    if (provider === 'INSTAGRAM' && chat?.is_1to1 !== false) chatName = str(chat?.name);
    userId = userId ?? str(chat?.user_id) ?? str(obj(chat?.user).id);
  } catch (error) {
    if (!userId) throw error;
  }
  if (userId) {
    try {
      const profile = toChatUserSummary(
        await client.get<Obj>(accountPath(accountId, `/users/${encodeURIComponent(userId)}`)),
        provider,
      );
      if (profile) {
        return {
          handle: profile.handle ?? fromChat?.handle ?? chatName,
          name: profile.name ?? fromChat?.name ?? null,
          avatarUrl: profile.avatarUrl ?? fromChat?.avatarUrl ?? null,
          profileUrl: profile.profileUrl ?? fromChat?.profileUrl ?? profileUrlFor(provider, chatName),
        };
      }
    } catch (error) {
      if (!fromChat && !chatName) throw error;
    }
  }
  if (fromChat) return fromChat;
  return chatName ? toChatUserSummary({ public_identifier: chatName }, provider) : null;
}
