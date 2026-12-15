import { useQuery } from "@tanstack/react-query";

const STORAGE_KEY_PREFIX = "aca_gh_stars:";

function readCachedStars(repo: string): number | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${repo}`);
    if (!raw) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedStars(repo: string, count: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${repo}`, String(count));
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
  return useQuery({
    queryKey: ["github-stars", repo],
    queryFn: async (): Promise<number> => {
      const res = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      const body = (await res.json()) as { stargazers_count?: number };
      const count = body.stargazers_count ?? 0;
      writeCachedStars(repo, count);
      return count;
    },
    initialData: () => readCachedStars(repo),
    staleTime: 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}
