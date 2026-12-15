// Minimal self-hosted header/footer for /terms, /privacy, and /support (no marketing site).
import { Link } from "react-router-dom";

export function MarketingNav() {
  return (
    <header className="border-b border-border bg-background/95">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
        <Link to="/" className="text-base font-semibold tracking-tight text-foreground">ACA</Link>
        <Link to="/auth" className="text-sm font-medium text-muted-foreground hover:text-foreground">Sign in</Link>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-muted-foreground">
        <span>ACA (Self-hosted)</span>
        <div className="flex items-center gap-4">
          <Link to="/terms" className="hover:text-foreground">Terms</Link>
          <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link to="/support" className="hover:text-foreground">Support</Link>
        </div>
      </div>
    </footer>
  );
}
