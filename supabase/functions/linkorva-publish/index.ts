// Linkorva publishing endpoint for the ACA blog.
// Public URL: POST https://www.automatedclientacquisition.com/api/linkorva
// (vercel.json rewrites it here). No user JWT: every request is gated by
// Linkorva's Ed25519 signature, checked in handler.ts.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (standard).

import { createClient } from "npm:@supabase/supabase-js@^2";
import { PUBLIC_SITE_URL, requireEnv } from "../_shared/site-config.ts";
import { type BlogRow, handleLinkorva, STORAGE_BUCKET } from "./handler.ts";

const supabase = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));

const store = {
  async get(slug: string) {
    const { data, error } = await supabase
      .from("blog_posts")
      .select("slug, content, published_at")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw new Error(`blog_posts read failed: ${error.message}`);
    return data as Pick<BlogRow, "slug" | "content" | "published_at"> | null;
  },
  async upsert(row: BlogRow) {
    const { error } = await supabase.from("blog_posts").upsert(row, { onConflict: "slug" });
    if (error) throw new Error(`blog_posts upsert failed: ${error.message}`);
  },
  async remove(slug: string) {
    const { error } = await supabase.from("blog_posts").delete().eq("slug", slug);
    if (error) throw new Error(`blog_posts delete failed: ${error.message}`);
  },
};

const images = {
  async put(path: string, bytes: Uint8Array, contentType: string) {
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, bytes, { contentType, upsert: true, cacheControl: "3600" });
    if (error) throw new Error(`Storage upload failed for ${path}: ${error.message}`);
    return supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  },
  async remove(paths: string[]) {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  },
};

Deno.serve((req) => handleLinkorva(req, { store, images, siteUrl: PUBLIC_SITE_URL }));
