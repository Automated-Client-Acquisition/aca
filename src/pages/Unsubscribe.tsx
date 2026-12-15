import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import "@/styles/aca-home.css";
import "@/styles/marketing-system.css";

const Unsubscribe = () => {
  const [searchParams] = useSearchParams();
  const status = searchParams.get("status");
  const isSuccess = status === "success";

  return (
    <div className="aca-marketing aca-auth-shell aca-auth-shell--unified">
      <div className="aca-auth-nav-wrap">
        <header className="aca-auth-nav">
          <div className="aca-auth-nav__inner">
            <Link to="/" className="aca-auth-nav__brand" aria-label="ACA home">
              <img src="/logo.svg" alt="ACA" width="76" height="28" />
            </Link>
            <div className="aca-auth-nav__right">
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
            <div style={{ display: "flex", justifyContent: "center", padding: "6px 0 18px" }}>
              {isSuccess ? (
                <CheckCircle2 className="h-11 w-11" style={{ color: "#157347" }} />
              ) : (
                <XCircle className="h-11 w-11" style={{ color: "#d9462f" }} />
              )}
            </div>
            {isSuccess ? (
              <>
                <h1>You have been <em>unsubscribed</em>.</h1>
                <p className="aca-auth-sub">
                  You will no longer receive emails from this sender.
                </p>
              </>
            ) : (
              <>
                <h1>Link invalid or <em>expired</em>.</h1>
                <p className="aca-auth-sub">
                  This unsubscribe link is invalid or has already expired.
                </p>
              </>
            )}
            <p style={{ fontSize: 12.5, color: "#686863", margin: 0 }}>
              You can safely close this page.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Unsubscribe;
