import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { MetaError } from "./meta-ads.ts";
import {
  deletePageComment,
  editPageComment,
  listPageComments,
  listPagePosts,
  publishPageComment,
  setPageCommentHidden,
} from "./meta-page-comments.ts";

const page = { id: "1000", accessToken: "page-token-fixture" };
const postId = "1000_2000";
const commentId = "2000_3000";
const otherComment = "9000_8000";
const ownedPost = { id: postId, from: { id: page.id } };

function graphFixture(...responses: Array<object | Response>) {
  const calls: Array<{ url: URL; method: string; fields: URLSearchParams; authorization: string | null }> = [];
  const send: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    assertEquals(url.origin, "https://graph.facebook.com");
    assertEquals(url.searchParams.has("access_token"), false);
    assertEquals(init?.redirect, "error");
    calls.push({
      url,
      method,
      fields: init?.body instanceof URLSearchParams ? init.body : url.searchParams,
      authorization: new Headers(init?.headers).get("authorization"),
    });
    const body = responses.shift();
    if (!body) return Promise.reject(new Error("Unexpected Graph call"));
    return Promise.resolve(body instanceof Response ? body : Response.json(body));
  };
  return { calls, send };
}

Deno.test("Page posts expose a cursor without forwarding Meta paging URLs or visitor posts", async () => {
  const fixture = graphFixture({
    data: [
      { ...ownedPost, message: "Our post", permalink_url: "https://www.facebook.com/aca/posts/2000" },
      { id: "1000_9999", from: { id: "9999" } },
      { id: "9999_1000", from: { id: "1000" } },
    ],
    paging: { next: "https://graph.facebook.com/v27.0/1000/published_posts?access_token=secret", cursors: { after: "CURSOR_1" } },
  });
  const result = await listPagePosts(page, { after: "START" }, fixture.send);
  assertEquals(result, {
    data: [{
      id: postId,
      message: "Our post",
      created_time: null,
      permalink_url: "https://www.facebook.com/aca/posts/2000",
    }],
    next: "CURSOR_1",
  });
  assertEquals(fixture.calls[0].fields.get("after"), "START");
  assertEquals(fixture.calls[0].authorization, "Bearer page-token-fixture");
});

Deno.test("Page comments fail closed when post ID or Meta owner differs", async () => {
  const outsidePage = graphFixture();
  await assertRejects(
    () => listPageComments(page, "9999_2000", {}, outsidePage.send),
    MetaError,
    "does not belong",
  );
  assertEquals(outsidePage.calls.length, 0);

  const changedOwner = graphFixture({ id: postId, from: { id: "9999" } });
  await assertRejects(
    () => publishPageComment(page, { postId, message: "Test" }, changedOwner.send),
    MetaError,
    "does not belong",
  );
  assertEquals(changedOwner.calls.map((call) => call.method), ["GET"]);
});

Deno.test("Replies only target comments found in the selected post's stream", async () => {
  const outsidePost = graphFixture(ownedPost, { data: [{ id: otherComment, can_comment: true }] });
  await assertRejects(
    () => publishPageComment(page, { postId, parentCommentId: commentId, message: "Reply" }, outsidePost.send),
    MetaError,
    "could not be found",
  );
  assertEquals(outsidePost.calls.map((call) => call.method), ["GET", "GET"]);

  const withinPost = graphFixture(ownedPost, { data: [{ id: commentId, can_comment: true }] }, { id: "2000_4000" });
  assertEquals(await publishPageComment(page, { postId, parentCommentId: commentId, message: "Reply", after: "PAGE_2" }, withinPost.send), {
    id: "2000_4000",
  });
  assertEquals(withinPost.calls[1].fields.get("after"), "PAGE_2");
  assertEquals(withinPost.calls[2].url.pathname, "/v27.0/2000_3000/comments");
  assertEquals(withinPost.calls[2].fields.get("message"), "Reply");
});

Deno.test("Moderation verifies comment membership with paging before changing visibility", async () => {
  const fixture = graphFixture(
    ownedPost,
    { data: [{ id: otherComment }], paging: { next: "https://elsewhere.test", cursors: { after: "MORE" } } },
    { data: [{ id: commentId }] },
    { success: true },
  );
  assertEquals(await setPageCommentHidden(page, { postId, commentId, hidden: false }, fixture.send), { success: true });
  assertEquals(fixture.calls[2].url.pathname, "/v27.0/1000_2000/comments");
  assertEquals(fixture.calls[2].fields.get("after"), "MORE");
  assertEquals(fixture.calls[3].url.pathname, "/v27.0/2000_3000");
  assertEquals(fixture.calls[3].fields.get("is_hidden"), "false");
});

Deno.test("Meta errors are actionable without provider response content", async () => {
  const fixture = graphFixture(Response.json(
    { error: { code: 190, message: "Meta returned a token or private comment body" } },
    { status: 400 },
  ));
  const error = await assertRejects(() => listPagePosts(page, {}, fixture.send), MetaError, "Reconnect Facebook");
  assertEquals(error.message, "Reconnect Facebook to manage this Page.");
  assertEquals(error.status, 401);
});

Deno.test("Page comment edits only change comments written by the connected Page", async () => {
  const visitor = graphFixture(ownedPost, { data: [{ id: commentId, from: { id: "9999" } }] });
  await assertRejects(
    () => editPageComment(page, { postId, commentId, message: "Edited" }, visitor.send),
    MetaError,
    "only edit comments written by",
  );
  assertEquals(visitor.calls.map((call) => call.method), ["GET", "GET"]);

  const author = graphFixture(ownedPost, { data: [{ id: commentId, from: { id: page.id } }] }, { success: true });
  assertEquals(await editPageComment(page, { postId, commentId, message: "Edited" }, author.send), { success: true });
  assertEquals(author.calls[2].fields.get("message"), "Edited");
});

Deno.test("Page comment deletion rejects missing confirmation before contacting Meta", async () => {
  const blocked = graphFixture();
  await assertRejects(
    () => deletePageComment(page, { postId, commentId, confirm: "true" }, blocked.send),
    MetaError,
    "Confirm that you want",
  );
  assertEquals(blocked.calls.length, 0);

  const confirmed = graphFixture(ownedPost, { data: [{ id: commentId }] }, { success: true });
  assertEquals(await deletePageComment(page, { postId, commentId, confirm: true }, confirmed.send), { success: true });
  assertEquals(confirmed.calls[2].method, "DELETE");
  assertEquals(confirmed.calls[2].url.pathname, "/v27.0/2000_3000");
});

Deno.test("Page comment rows keep moderation and thread metadata without exposing author IDs", async () => {
  const fixture = graphFixture(ownedPost, {
    data: [
      {
        id: commentId,
        from: { id: page.id, name: "Test Page" },
        message: "Page reply",
        parent: { id: "2000_1234" },
        is_hidden: false,
        can_comment: true,
      },
      { id: "2000_4444", from: { id: "3333", name: "Visitor" }, is_hidden: true },
    ],
  });
  const result = await listPageComments(page, postId, {}, fixture.send);
  assertEquals(result.data, [
    {
      id: commentId,
      message: "Page reply",
      created_time: null,
      from: { name: "Test Page" },
      parent: { id: "2000_1234" },
      is_hidden: false,
      can_comment: true,
      can_edit: true,
    },
    {
      id: "2000_4444",
      message: null,
      created_time: null,
      from: { name: "Visitor" },
      parent: null,
      is_hidden: true,
      can_comment: false,
      can_edit: false,
    },
  ]);
});
