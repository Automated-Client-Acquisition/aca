import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, ArrowRight } from "lucide-react";
import "@/styles/aca-home.css";
import "@/styles/marketing-system.css";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="aca-marketing aca-auth-shell aca-auth-shell--unified">
      <Helmet>
        <title>Page not found | ACA</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="aca-auth-nav-wrap">
        <header className="aca-auth-nav">
          <div className="aca-auth-nav__inner">
            <Link to="/" className="aca-auth-nav__brand" aria-label="ACA home">
              <img src="/logo.svg" alt="ACA" width="76" height="28" />
            </Link>
            <div className="aca-auth-nav__right">
              <Link to="/get-started" className="aca-auth-nav__btn aca-auth-nav__btn--dark">
                Start Free Trial <ArrowRight size={14} />
              </Link>
              <Link to="/" className="aca-auth-nav__btn aca-auth-nav__btn--ghost">
                <ArrowLeft size={14} />
                <span>Home</span>
              </Link>
            </div>
          </div>
        </header>
      </div>

      <div className="aca-auth-center">
        <div className="aca-auth-bezel">
          <div className="aca-auth-card" style={{ textAlign: "center" }}>
            <span
              style={{
                display: "inline-flex",
                padding: "4px 11px",
                borderRadius: 999,
                background: "#f6f4ef",
                border: "1px solid rgba(21, 22, 25, 0.12)",
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.08em",
                color: "#d9462f",
                marginBottom: 14,
              }}
            >
              404 · NOT FOUND
            </span>
            <h1>This page <em>moved</em>.</h1>
            <p className="aca-auth-sub">
              The link you followed doesn't exist or has been relocated.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Link to="/" className="aca-auth-submit" style={{ textDecoration: "none", color: "#ffffff" }}>
                Back to homepage <ArrowRight size={15} />
              </Link>
              <Link
                to="/campaigns"
                className="aca-auth-submit"
                style={{
                  background: "#ffffff",
                  color: "#151619",
                  border: "1px solid rgba(21, 22, 25, 0.15)",
                  boxShadow: "none",
                  textDecoration: "none",
                }}
              >
                Open workspace
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
