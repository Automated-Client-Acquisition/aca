import { useQuery } from "@tanstack/react-query";

const STORAGE_KEY_PREFIX = "aca_gh_stars:";
const STALE_TIME_MS = 60 * 60 * 1000;
const FALLBACK_STARS_BY_REPO: Record<string, number> = {
  "Automated-Client-Acquisition/aca": 24,
};

interface CachedStars {
  count: number;
  updatedAt: number;
}

function getFallbackStars(repo: string): number | undefined {
  return FALLBACK_STARS_BY_REPO[repo];
}

function readCachedStars(repo: string): CachedStars | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${repo}`);
    if (!raw) return undefined;
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw) as Partial<CachedStars>;
      if (
        typeof parsed.count === "number" &&
        Number.isFinite(parsed.count) &&
        parsed.count >= 0 &&
        typeof parsed.updatedAt === "number" &&
        Number.isFinite(parsed.updatedAt)
      ) {
        return { count: parsed.count, updatedAt: parsed.updatedAt };
      }
      return undefined;
    }
    // Legacy plain-number cache entry (had no timestamp, which caused TanStack
    // Query to treat it as fresh forever). Mark updatedAt: 0 so it refetches.
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0
      ? { count: parsed, updatedAt: 0 }
      : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedStars(repo: string, count: number): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedStars = { count, updatedAt: Date.now() };
    window.localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${repo}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Public star count for a GitHub repo, for the marketing nav.
 *
 * Unauthenticated GitHub API calls are limited to 60 an hour per visitor IP,
 * so the count stays fresh for an hour and is never retried.
 *
 * Do not set gcTime here. scripts/prerender.mjs renders these pages in Node,
 * where TanStack's default gcTime is Infinity; a finite one schedules a cache
 * cleanup timer that keeps the process alive after the pages are written.
 */
export function useGitHubStars(repo: string) {
  const cached = readCachedStars(repo);
  const fallback = getFallbackStars(repo);
  const initialCount =
    cached && fallback !== undefined
      ? Math.max(cached.count, fallback)
      : cached?.count ?? fallback;

  return useQuery({
    queryKey: ["github-stars", repo],
    queryFn: async (): Promise<number> => {
      const res = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      const body = (await res.json()) as { stargazers_count?: number };
      const liveCount = body.stargazers_count ?? 0;
      const count =
        fallback !== undefined ? Math.max(liveCount, fallback) : liveCount;
      writeCachedStars(repo, count);
      return count;
    },
    initialData: initialCount,
    initialDataUpdatedAt: cached ? cached.updatedAt : 0,
    staleTime: STALE_TIME_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
}
