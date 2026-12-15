import { classifyGraphError, MetaError } from "./meta-ads.ts";

const GRAPH = "https://graph.facebook.com/v27.0/";
const PAGE_SIZE = "25";
const MEMBERSHIP_PAGE_LIMIT = 12;
const COMMENT_FIELDS = "id,message,created_time,from{id,name},parent{id},is_hidden,can_comment";
const NUMERIC_ID = /^\d{1,32}$/;
const COMPOUND_ID = /^\d{1,32}_\d{1,32}$/;

export interface MetaPage {
  id: string;
  accessToken: string;
}

export interface PagePost {
  id: string;
  message: string | null;
  created_time: string | null;
  permalink_url: string | null;
}

export interface PageComment {
  id: string;
  message: string | null;
  created_time: string | null;
  from: { name: string } | null;
  parent: { id: string } | null;
  is_hidden: boolean | null;
  can_comment: boolean;
  can_edit: boolean;
}

export interface PageCursor {
  after?: unknown;
}

interface CommentTarget extends PageCursor {
  postId: unknown;
  commentId: unknown;
}

interface GraphPostData {
  id?: unknown;
  from?: { id?: unknown };
  message?: unknown;
  created_time?: unknown;
  permalink_url?: unknown;
}

interface GraphCommentData {
  id?: unknown;
  message?: unknown;
  created_time?: unknown;
  from?: { id?: unknown; name?: unknown };
  parent?: { id?: unknown };
  is_hidden?: unknown;
  can_comment?: unknown;
}

interface GraphCollection<T> {
  data?: T[];
  paging?: { next?: string; cursors?: { after?: unknown } };
}

function isCommentId(id: unknown): id is string {
  return typeof id === "string" && (NUMERIC_ID.test(id) || COMPOUND_ID.test(id));
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function cursor(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > 2048 || !/^[a-zA-Z0-9._+=/-]+$/.test(value)) {
    throw new MetaError("The Facebook pagination cursor is invalid.", "input", 400);
  }
  return value;
}

function nextCursor<T>(page: GraphCollection<T>): string | null {
  return page.paging?.next ? cursor(page.paging.cursors?.after) ?? null : null;
}

function validatedPage(page: MetaPage) {
  if (!NUMERIC_ID.test(page.id) || !page.accessToken) {
    throw new MetaError("Connect a Facebook Page to manage its comments.", "auth", 409);
  }
}

function validatedPostId(page: MetaPage, postId: unknown): string {
  validatedPage(page);
  if (typeof postId !== "string" || !COMPOUND_ID.test(postId) || !postId.startsWith(`${page.id}_`)) {
    throw new MetaError("This post does not belong to the connected Facebook Page.", "permission", 404);
  }
  return postId;
}

async function graphRequest<T>(
  page: MetaPage,
  path: string,
  params: Record<string, string>,
  send: typeof fetch,
  method: "GET" | "POST" | "DELETE" = "GET",
): Promise<T> {
  const url = new URL(path, GRAPH);
  const fields = new URLSearchParams(params);
  const headers = { Authorization: `Bearer ${page.accessToken}` };
  if (method === "GET") url.search = fields.toString();

  let response: Response;
  try {
    response = await send(url, {
      method,
      headers,
      body: method === "POST" ? fields : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    const message = method === "GET"
      ? "Facebook could not be reached. Please try again."
      : "Facebook did not confirm the change. Refresh the comments before retrying.";
    throw new MetaError(message, "other", 502);
  }
  const body = await response.json().catch(() => null);
  if (response.ok && body && !body.error) return body as T;

  // Provider errors can contain private content or credentials. Return actionable messages without provider details.
  const error = classifyGraphError(body, response.status);
  if (error.kind === "auth") throw new MetaError("Reconnect Facebook to manage this Page.", "auth", 401);
  if (error.kind === "rate_limit") throw new MetaError("Facebook is temporarily limiting requests. Try again shortly.", "rate_limit", 429);
  if (error.kind === "permission") throw new MetaError("Facebook did not grant the required Page permissions.", "permission", 403);
  if (error.kind === "input") throw new MetaError("Facebook could not process this request. Refresh the Page posts and comments.", "input", 400);
  throw new MetaError("Facebook could not confirm the request. Refresh before retrying.", "other", 502);
}

function permalink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password &&
      (url.hostname === "facebook.com" || url.hostname === "www.facebook.com" || url.hostname === "m.facebook.com")) {
      return url.href;
    }
  } catch {
    // Meta can omit the permalink, including for unavailable posts.
  }
  return null;
}

async function verifyPost(page: MetaPage, input: unknown, send: typeof fetch) {
  const id = validatedPostId(page, input);
  const post = await graphRequest<GraphPostData>(page, id, { fields: "id,from{id}" }, send);
  if (post.id !== id || post.from?.id !== page.id) {
    throw new MetaError("This post does not belong to the connected Facebook Page.", "permission", 404);
  }
  return id;
}

function commentsPage(
  page: MetaPage,
  postId: string,
  after: string | undefined,
  fields: string,
  send: typeof fetch,
) {
  return graphRequest<GraphCollection<GraphCommentData>>(page, `${postId}/comments`, {
    fields,
    filter: "stream",
    order: "reverse_chronological",
    limit: PAGE_SIZE,
    ...(after ? { after } : {}),
  }, send);
}

async function verifyComment(page: MetaPage, postId: string, input: unknown, after: unknown, send: typeof fetch) {
  if (!isCommentId(input)) throw new MetaError("Choose a valid Facebook comment.", "input", 400);

  // Only trust IDs actually returned by the verified post's comments edge. A valid-looking comment ID alone is insufficient.
  let current = cursor(after);
  const seen = new Set<string>();
  for (let index = 0; index < MEMBERSHIP_PAGE_LIMIT; index++) {
    const result = await commentsPage(page, postId, current, "id,can_comment,from{id}", send);
    const match = result.data?.find((row) => row.id === input);
    if (match) return { ...match, id: input };
    const next = nextCursor(result);
    if (!next || next === current || seen.has(next)) break;
    seen.add(next);
    current = next;
  }
  throw new MetaError("This comment could not be found on the selected Facebook post. Refresh the comments and try again.", "permission", 404);
}

export async function listPagePosts(page: MetaPage, options: PageCursor = {}, send: typeof fetch = fetch) {
  validatedPage(page);
  const after = cursor(options.after);
  const result = await graphRequest<GraphCollection<GraphPostData>>(page, `${page.id}/published_posts`, {
    fields: "id,from{id},message,created_time,permalink_url",
    limit: PAGE_SIZE,
    ...(after ? { after } : {}),
  }, send);
  const data = (result.data ?? []).flatMap((post): PagePost[] => {
    if (typeof post.id !== "string" || !COMPOUND_ID.test(post.id) || !post.id.startsWith(`${page.id}_`) ||
      post.from?.id !== page.id) return [];
    return [{
      id: post.id,
      message: asString(post.message),
      created_time: asString(post.created_time),
      permalink_url: permalink(post.permalink_url),
    }];
  });
  return { data, next: nextCursor(result) };
}

export async function listPageComments(page: MetaPage, postId: unknown, options: PageCursor = {}, send: typeof fetch = fetch) {
  const after = cursor(options.after);
  const id = await verifyPost(page, postId, send);
  const result = await commentsPage(page, id, after, COMMENT_FIELDS, send);
  const data = (result.data ?? []).flatMap((comment): PageComment[] => {
    if (!isCommentId(comment.id)) return [];
    const name = asString(comment.from?.name);
    return [{
      id: comment.id,
      message: asString(comment.message),
      created_time: asString(comment.created_time),
      from: name ? { name } : null,
      parent: isCommentId(comment.parent?.id) ? { id: comment.parent.id } : null,
      is_hidden: typeof comment.is_hidden === "boolean" ? comment.is_hidden : null,
      can_comment: comment.can_comment === true,
      can_edit: comment.from?.id === page.id,
    }];
  });
  return { data, next: nextCursor(result) };
}

function commentText(value: unknown): string {
  const message = typeof value === "string" ? value.trim() : "";
  if (!message || message.length > 8000) throw new MetaError("Enter a comment of 1 to 8,000 characters.", "input", 400);
  return message;
}

export async function publishPageComment(
  page: MetaPage,
  input: PageCursor & { postId: unknown; message: unknown; parentCommentId?: unknown },
  send: typeof fetch = fetch,
) {
  const message = commentText(input.message);
  const postId = await verifyPost(page, input.postId, send);
  let target = postId;
  if (input.parentCommentId !== undefined && input.parentCommentId !== null) {
    const parent = await verifyComment(page, postId, input.parentCommentId, input.after, send);
    if (parent.can_comment !== true) {
      throw new MetaError("Facebook does not allow replies to this comment.", "permission", 403);
    }
    target = parent.id;
  }
  const result = await graphRequest<{ id?: unknown }>(page, `${target}/comments`, { message }, send, "POST");
  if (!isCommentId(result.id)) throw new MetaError("Facebook did not confirm the comment. Refresh before retrying.", "other", 502);
  return { id: result.id };
}

export async function setPageCommentHidden(
  page: MetaPage,
  input: CommentTarget & { hidden: unknown },
  send: typeof fetch = fetch,
) {
  if (typeof input.hidden !== "boolean") throw new MetaError("Choose whether the comment is hidden.", "input", 400);
  const postId = await verifyPost(page, input.postId, send);
  const comment = await verifyComment(page, postId, input.commentId, input.after, send);
  const result = await graphRequest<{ success?: unknown }>(
    page, comment.id, { is_hidden: String(input.hidden) }, send, "POST",
  );
  if (result.success !== true) throw new MetaError("Facebook did not confirm the visibility change. Refresh before retrying.", "other", 502);
  return { success: true };
}

export async function editPageComment(
  page: MetaPage,
  input: CommentTarget & { message: unknown },
  send: typeof fetch = fetch,
) {
  const message = commentText(input.message);
  const postId = await verifyPost(page, input.postId, send);
  const comment = await verifyComment(page, postId, input.commentId, input.after, send);
  if (comment.from?.id !== page.id) throw new MetaError("You can only edit comments written by this Facebook Page.", "permission", 403);
  const result = await graphRequest<{ success?: unknown }>(page, comment.id, { message }, send, "POST");
  if (result.success !== true) throw new MetaError("Facebook did not confirm the edit. Refresh before retrying.", "other", 502);
  return { success: true };
}

export async function deletePageComment(
  page: MetaPage,
  input: CommentTarget & { confirm?: unknown },
  send: typeof fetch = fetch,
) {
  if (input.confirm !== true) throw new MetaError("Confirm that you want to permanently delete this comment.", "input", 400);
  const postId = await verifyPost(page, input.postId, send);
  const comment = await verifyComment(page, postId, input.commentId, input.after, send);
  const result = await graphRequest<{ success?: unknown }>(page, comment.id, {}, send, "DELETE");
  if (result.success !== true) throw new MetaError("Facebook did not confirm deletion. Refresh before retrying.", "other", 502);
  return { success: true };
}
