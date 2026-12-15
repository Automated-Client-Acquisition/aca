import { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { Loader2, AlertCircle, ArrowLeft, ArrowRight, Check } from "lucide-react";
import { loginSchema, signupSchema, type LoginFormData, type SignupFormData } from "@/lib/auth-validation";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import "@/styles/aca-home.css";
import { connectingAppName, safeNextPath } from "@/lib/safe-next";
import { APP_HOME } from "@/components/hub/hubs";
import { SELF_HOSTED } from "@/config/site";

/** Shown in-form, not just as a toast: a toast auto-dismisses and is easy to
 *  miss, and "nothing visibly happened" is exactly how a wrong password used to
 *  read on this page. */
type AuthAlert = { title: string; detail?: string; action?: "reset" };

export default function Auth() {
  const [isLoading, setIsLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<"signup" | "login">(() => searchParams.get("mode") === "login" ? "login" : "signup");
  const [alert, setAlert] = useState<AuthAlert | null>(null);
  const { signIn, signUp, user } = useAuth();
  const navigate = useNavigate();
  // Where to land after auth. An MCP consent request must resume, not drop
  // the user on the dashboard or onboarding.
  const next = safeNextPath(searchParams.get("next"));
  const afterLogin = next ?? APP_HOME;
  const connectingApp = connectingAppName(next);
  const googleSignInEnabled = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  const loginForm = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const signupForm = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });

  useEffect(() => {
    if (user) navigate(afterLogin, { replace: true });
  }, [user, navigate, afterLogin]);

  // Surface an alert in the form AND as a toast, so the outcome is impossible
  // to miss whichever one the user is looking at.
  const raise = (next: AuthAlert) => {
    setAlert(next);
    toast({ title: next.title, description: next.detail, variant: "destructive" });
  };

  const handleLogin = async (data: LoginFormData) => {
    setIsLoading(true);
    setAlert(null);
    try {
      const { error } = await signIn(data.email, data.password);
      if (error) {
        // Supabase exposes a stable `code` on newer GoTrue versions; the
        // message match is the fallback for older responses.
        const code = (error as { code?: string }).code;
        const status = (error as { status?: number }).status;
        const message = error.message ?? "";

        if (code === "invalid_credentials" || message.includes("Invalid login credentials")) {
          raise({
            title: "Wrong email or password",
            detail: "That password doesn't match this account. Check for caps lock, or reset it.",
            action: "reset",
          });
          loginForm.setValue("password", "");
          loginForm.setFocus("password");
        } else if (code === "email_not_confirmed" || message.includes("Email not confirmed")) {
          raise({ title: "Email not confirmed", detail: "Confirm your account from the signup email first." });
        } else if (code === "over_request_rate_limit" || status === 429) {
          raise({ title: "Too many attempts", detail: "Wait a minute, then try again." });
        } else if (code === "user_banned") {
          raise({ title: "Account locked", detail: "Contact support to get this account reopened." });
        } else {
          raise({ title: "Login failed", detail: message || "Please try again." });
        }
      } else {
        toast({ title: "Welcome back!", description: "You've successfully logged in." });
        navigate(afterLogin);
      }
    } catch {
      raise({ title: "Couldn't reach the server", detail: "Check your connection and try again." });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (data: SignupFormData) => {
    setIsLoading(true);
    setAlert(null);
    try {
      const { error } = await signUp(data.email, data.password, data.fullName, next ?? undefined);
      if (error) {
        if (error.message.includes("User already registered")) {
          raise({ title: "Account already exists", detail: "Sign in instead, or reset your password.", action: "reset" });
          setMode("login");
          loginForm.setValue("email", data.email);
        } else if (error.message.includes("pwned") || error.message.includes("leaked") || error.message.includes("compromised") || error.message.includes("data breach")) {
          raise({ title: "Password found in a data breach", detail: "Please choose a different password." });
        } else if (error.message.includes("Password")) {
          raise({ title: "Weak password", detail: "Please choose a stronger password." });
        } else {
          raise({ title: "Signup failed", detail: error.message });
        }
      } else {
        if (connectingApp) {
          toast({ title: "Account created!", description: `Finish connecting ${connectingApp}.` });
        } else {
          toast({ title: "Account created!", description: "Let's set up your acquisition workspace." });
        }
        navigate(next ?? "/onboarding");
      }
    } catch {
      toast({ title: "An error occurred", description: "Please try again later.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="aca-marketing aca-auth-shell aca-auth-shell--unified">
      <style>{`
        .aca-auth-shell--unified {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          justify-content: flex-start;
          min-height: 100vh;
          padding: 0;
        }
        .aca-auth-nav-wrap {
          position: sticky;
          top: 14px;
          z-index: 80;
          padding: 0 20px;
          margin-top: 14px;
        }
        .aca-auth-nav {
          max-width: 1220px;
          margin: 0 auto;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.88);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          border: 1px solid rgba(21, 22, 25, 0.1);
          box-shadow: 0 2px 6px rgba(21, 22, 25, 0.04), 0 14px 32px -12px rgba(21, 22, 25, 0.1);
        }
        .aca-auth-nav__inner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 60px;
          padding: 0 14px 0 20px;
          gap: 16px;
        }
        .aca-auth-nav__brand img { display: block; width: 76px; height: 28px; }
        .aca-auth-nav__right { display: inline-flex; align-items: center; gap: 8px; }
        .aca-auth-nav__btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 38px;
          padding: 0 15px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .aca-auth-nav__btn--ghost {
          background: #ffffff;
          border: 1px solid rgba(21, 22, 25, 0.15);
          color: #151619;
        }
        .aca-auth-nav__btn--ghost:hover {
          background: #efece4;
          border-color: #121316;
        }
        .aca-auth-shell .aca-auth-nav__btn--dark {
          background: #121316;
          border: 1px solid #121316;
          color: #ffffff !important;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 12px -2px rgba(18, 19, 22, 0.22);
        }
        .aca-auth-shell .aca-auth-nav__btn--dark:hover { background: #25272c; color: #ffffff !important; }

        .aca-auth-main {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          width: min(1120px, calc(100% - 56px));
          margin: 0 auto;
          padding: 36px 0 56px;
        }
        .aca-auth-grid {
          width: 100%;
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 460px);
          gap: 56px;
          align-items: center;
        }
        .aca-auth-echo {
          position: relative;
          display: inline-flex;
          align-items: center;
          margin-bottom: 16px;
          color: #d9462f;
        }
        .aca-auth-echo::before, .aca-auth-echo::after {
          content: "";
          position: absolute;
          inset: 0;
          border-radius: 999px;
          pointer-events: none;
        }
        .aca-auth-echo::before { transform: translateX(6px); background: currentColor; opacity: 0.14; }
        .aca-auth-echo::after { transform: translateX(12px); background: currentColor; opacity: 0.07; }
        .aca-auth-echo__pill {
          position: relative;
          z-index: 1;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px 13px;
          border-radius: 999px;
          background: #ffffff;
          border: 1px solid rgba(21, 22, 25, 0.12);
          font-family: "JetBrains Mono", ui-monospace, monospace;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.07em;
          text-transform: uppercase;
          color: #151619;
          box-shadow: 0 1px 2px rgba(21, 22, 25, 0.05);
        }
        .aca-auth-echo__dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }

        .aca-auth-pitch h2 {
          font-family: "Bricolage Grotesque", "Inter", sans-serif;
          font-style: normal;
          font-size: clamp(34px, 3.6vw, 48px);
          line-height: 1.04;
          letter-spacing: -0.038em;
          font-weight: 750;
          text-wrap: balance;
          color: #151619;
          margin: 0 0 22px;
        }
        .aca-auth-pitch h2 em { font-style: normal; color: #d9462f; }
        .aca-auth-offer {
          display: flex;
          align-items: center;
          gap: 16px;
          margin: 0 0 22px;
          padding: 16px 18px;
          border-radius: 15px;
          background: rgba(255, 255, 255, 0.8);
          border: 1px solid rgba(21, 22, 25, 0.085);
        }
        .aca-auth-offer strong {
          font-family: "Bricolage Grotesque", "Inter", sans-serif;
          font-size: 38px;
          font-weight: 750;
          letter-spacing: -0.04em;
          line-height: 1;
          color: #151619;
        }
        .aca-auth-offer strong span { font-size: 14px; font-weight: 500; letter-spacing: 0; color: #71716c; }
        .aca-auth-offer > span {
          padding-left: 16px;
          border-left: 1px solid rgba(21, 22, 25, 0.12);
          font-size: 13.5px;
          line-height: 1.48;
          color: #4a4b4e;
        }
        .aca-auth-pitch ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 11px; }
        .aca-auth-pitch li {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          font-size: 14.5px;
          line-height: 1.5;
          color: #4a4b4e;
        }
        .aca-auth-pitch li svg { flex: none; margin-top: 3px; color: #157347; }

        .aca-auth-bezel {
          padding: 7px;
          border-radius: 24px;
          background: rgba(255, 255, 255, 0.62);
          border: 1px solid rgba(255, 255, 255, 0.92);
          box-shadow: 0 1px 2px rgba(21, 22, 25, 0.04), 0 24px 60px -22px rgba(21, 22, 25, 0.16);
        }
        .aca-auth-shell--unified .aca-auth-card {
          max-width: none;
          box-shadow: 0 1px 3px rgba(21, 22, 25, 0.04);
        }
        .aca-auth-shell--unified .aca-auth-logo { display: none; }
        .aca-auth-alert {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          background: #fff4ef;
          border: 1px solid rgba(217, 70, 47, 0.3);
          border-radius: 12px;
          padding: 12px 14px;
          margin-bottom: 16px;
          text-align: left;
        }
        .aca-auth-alert svg { flex: none; margin-top: 1px; color: var(--auth-error); }
        .aca-auth-alert strong { display: block; font-size: 13.5px; font-weight: 640; color: var(--auth-ink); }
        .aca-auth-alert p { margin: 3px 0 0; font-size: 13px; line-height: 1.5; color: var(--auth-muted); }
        .aca-auth-alert a { color: var(--auth-ink); font-weight: 640; text-decoration: underline; }
        .aca-auth-connect {
          background: #f6f4ef;
          border: 1px solid var(--auth-line);
          border-radius: 12px;
          padding: 12px 14px;
          margin-bottom: 16px;
          text-align: left;
        }
        .aca-auth-connect strong { display: block; font-size: 13.5px; font-weight: 640; color: var(--auth-ink); }
        .aca-auth-connect p { margin: 3px 0 0; font-size: 13px; line-height: 1.5; color: var(--auth-muted); }
        .aca-auth-inline-link {
          background: none;
          border: none;
          padding: 0;
          color: var(--auth-ink);
          font: inherit;
          font-weight: 640;
          text-decoration: underline;
          text-underline-offset: 3px;
          cursor: pointer;
        }
        .aca-auth-guided {
          margin-top: 14px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f6f4ef;
          border: 1px solid rgba(21, 22, 25, 0.08);
          font-size: 12.5px;
          color: #71716c;
          text-align: center;
        }
        .aca-auth-guided a {
          color: #151619;
          font-weight: 640;
          text-decoration: underline;
          text-underline-offset: 3px;
          white-space: nowrap;
        }
        @media (max-width: 920px) {
          .aca-auth-grid { grid-template-columns: 1fr; max-width: 460px; }
          .aca-auth-pitch { display: none; }
        }
        @media (max-width: 600px) {
          .aca-auth-nav-wrap { padding: 0 12px; }
          .aca-auth-main { width: calc(100% - 28px); padding: 24px 0 40px; }
          .aca-auth-card { padding: 24px 20px; }
        }
      `}</style>

      <div className="aca-auth-nav-wrap">
        <header className="aca-auth-nav">
          <div className="aca-auth-nav__inner">
            <Link to="/" className="aca-auth-nav__brand" aria-label="ACA home">
              <img src="/logo.svg" alt="ACA" width="76" height="28" />
            </Link>
            <div className="aca-auth-nav__right">
              {!SELF_HOSTED && (
                <Link to="/get-started" className="aca-auth-nav__btn aca-auth-nav__btn--dark">
                  Start Free Trial <ArrowRight size={14} />
                </Link>
              )}
              <Link to="/" className="aca-auth-nav__btn aca-auth-nav__btn--ghost">
                <ArrowLeft size={14} />
                <span>Home</span>
              </Link>
            </div>
          </div>
        </header>
      </div>

      <div className="aca-auth-main">
        <div className="aca-auth-grid">
          <aside className="aca-auth-pitch" aria-hidden="true">
            <div className="aca-auth-echo">
              <span className="aca-auth-echo__pill">
                <span className="aca-auth-echo__dot" />
                {SELF_HOSTED ? "Self-hosted workspace" : "Operator workspace · $67/mo flat"}
              </span>
            </div>
            <h2>Outbound and inbound, <em>run from one place.</em></h2>
            <div className="aca-auth-offer">
              {SELF_HOSTED ? (
                <>
                  <strong>Self-hosted</strong>
                  <span>Running on your own servers.<br />Your whole team included.</span>
                </>
              ) : (
                <>
                  <strong>$67<span>/month</span></strong>
                  <span>One flat platform subscription.<br />3-day free trial, no credit card.</span>
                </>
              )}
            </div>
            <ul>
              <li><Check size={17} />Unlimited leads, seats, and sending inboxes</li>
              <li><Check size={17} />Bring your own keys with zero token or credit markup</li>
              <li><Check size={17} />Full UI plus native MCP &amp; CLI for Claude and Codex</li>
            </ul>
          </aside>

          <div className="aca-auth-bezel">
            <div className="aca-auth-card">
        <div className="aca-auth-logo">
          <Link to="/"><img src="/logo.svg" alt="ACA" width="76" height="28" /></Link>
        </div>

        <div className="aca-auth-toggle">
          <button
            type="button"
            className={mode === "signup" ? "active" : ""}
            onClick={() => { setMode("signup"); setAlert(null); }}
          >
            Create account
          </button>
          <button
            type="button"
            className={mode === "login" ? "active" : ""}
            onClick={() => { setMode("login"); setAlert(null); }}
          >
            Sign in
          </button>
        </div>

        {connectingApp && (
          <div className="aca-auth-connect">
            <strong>Connect {connectingApp} to ACA</strong>
            <p>
              Create a free account or sign in. You'll come straight back to approve
              the connection, then continue in {connectingApp}.
            </p>
          </div>
        )}

        {alert && (
          <div className="aca-auth-alert" role="alert" aria-live="assertive">
            <AlertCircle className="h-4 w-4" />
            <div>
              <strong>{alert.title}</strong>
              {alert.detail && (
                <p>
                  {alert.detail}
                  {alert.action === "reset" && <> <Link to="/forgot-password">Reset your password</Link>.</>}
                </p>
              )}
            </div>
          </div>
        )}

        {mode === "signup" ? (
          <>
            <h1>Start booking <em>meetings</em>.</h1>
            <p className="aca-auth-sub">
              {SELF_HOSTED
                ? "Your own install. No credits. Unlimited everything."
                : "Free to start. No card. No credits. Unlimited everything."}
            </p>

            {googleSignInEnabled && (
              <>
                <GoogleSignInButton
                  onSuccess={() => { toast({ title: "Welcome!" }); navigate(afterLogin); }}
                  onError={(error) => toast({ title: "Google sign-in failed", description: error.message, variant: "destructive" })}
                />
                <div className="aca-auth-divider">or with email</div>
              </>
            )}

            <form className="aca-auth-form" onSubmit={signupForm.handleSubmit(handleSignup)}>
              <div>
                <label htmlFor="signup-name">Full name</label>
                <input id="signup-name" type="text" placeholder="John Doe" {...signupForm.register("fullName")} disabled={isLoading} />
                {signupForm.formState.errors.fullName && <div className="aca-auth-error">{signupForm.formState.errors.fullName.message}</div>}
              </div>
              <div>
                <label htmlFor="signup-email">Work email</label>
                <input id="signup-email" type="email" placeholder="you@company.com" {...signupForm.register("email")} disabled={isLoading} />
                {signupForm.formState.errors.email && <div className="aca-auth-error">{signupForm.formState.errors.email.message}</div>}
              </div>
              <div>
                <label htmlFor="signup-password">Password</label>
                <input id="signup-password" type="password" placeholder="Create a strong password" {...signupForm.register("password")} disabled={isLoading} />
                {signupForm.formState.errors.password && <div className="aca-auth-error">{signupForm.formState.errors.password.message}</div>}
              </div>
              <div>
                <label htmlFor="signup-confirm">Confirm password</label>
                <input id="signup-confirm" type="password" placeholder="Confirm your password" {...signupForm.register("confirmPassword")} disabled={isLoading} />
                {signupForm.formState.errors.confirmPassword && <div className="aca-auth-error">{signupForm.formState.errors.confirmPassword.message}</div>}
              </div>
              <button type="submit" className="aca-auth-submit" disabled={isLoading}>
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Create account →</>}
              </button>
            </form>

            {!connectingApp && !SELF_HOSTED && (
              <div className="aca-auth-guided">
                Pre-build drafts from your site?{" "}
                <Link to="/get-started">Start guided trial →</Link>
              </div>
            )}

            <div className="aca-auth-foot">
              By signing up you agree to our{" "}
              <Link to="/terms">Terms</Link> and{" "}
              <Link to="/privacy">Privacy</Link>.
            </div>
          </>
        ) : (
          <>
            <h1>Welcome <em>back</em>.</h1>
            <p className="aca-auth-sub">Sign in to continue to your workspace.</p>

            {googleSignInEnabled && (
              <>
                <GoogleSignInButton
                  onSuccess={() => { toast({ title: "Welcome back!" }); navigate(afterLogin); }}
                  onError={(error) => toast({ title: "Google sign-in failed", description: error.message, variant: "destructive" })}
                />
                <div className="aca-auth-divider">or with email</div>
              </>
            )}

            <form className="aca-auth-form" onSubmit={loginForm.handleSubmit(handleLogin)}>
              <div>
                <label htmlFor="login-email">Email</label>
                <input id="login-email" type="email" placeholder="you@example.com" {...loginForm.register("email")} disabled={isLoading} />
                {loginForm.formState.errors.email && <div className="aca-auth-error">{loginForm.formState.errors.email.message}</div>}
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label htmlFor="login-password" style={{ marginBottom: 0 }}>Password</label>
                  <Link to="/forgot-password" style={{ fontSize: 13, color: "var(--auth-link)", fontWeight: 600 }}>Forgot password?</Link>
                </div>
                <input id="login-password" type="password" placeholder="••••••••" {...loginForm.register("password")} disabled={isLoading} />
                {loginForm.formState.errors.password && <div className="aca-auth-error">{loginForm.formState.errors.password.message}</div>}
              </div>
              <button type="submit" className="aca-auth-submit" disabled={isLoading}>
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in →"}
              </button>
            </form>

            <div className="aca-auth-foot">
              No account yet?{" "}
              <button
                type="button"
                className="aca-auth-inline-link"
                onClick={() => setMode("signup")}
              >
                Create one
              </button>
            </div>
          </>
        )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
