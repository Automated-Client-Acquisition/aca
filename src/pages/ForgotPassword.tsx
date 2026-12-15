import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { Loader2, ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import "@/styles/aca-home.css";
import "@/styles/marketing-system.css";

const forgotPasswordSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPassword() {
  const [isLoading, setIsLoading] = useState(false);
  const [isEmailSent, setIsEmailSent] = useState(false);

  const form = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const handleSubmit = async (data: ForgotPasswordFormData) => {
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        if (error.message.includes("rate limit")) {
          toast({ title: "Too many requests", description: "Please wait a few minutes.", variant: "destructive" });
        } else {
          toast({ title: "Error", description: error.message, variant: "destructive" });
        }
      } else {
        setIsEmailSent(true);
      }
    } catch {
      toast({ title: "An error occurred", description: "Please try again later.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="aca-marketing aca-auth-shell aca-auth-shell--unified">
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
              <Link to="/auth?mode=login" className="aca-auth-nav__btn aca-auth-nav__btn--ghost">
                <ArrowLeft size={14} />
                <span>Sign in</span>
              </Link>
            </div>
          </div>
        </header>
      </div>

      <div className="aca-auth-center">
        <div className="aca-auth-bezel">
          <div className="aca-auth-card">
            {isEmailSent ? (
              <>
                <h1>Check your <em>email</em>.</h1>
                <p className="aca-auth-sub">
                  We've sent a reset link to <strong>{form.getValues("email")}</strong>. If you don't see it, check spam.
                </p>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "20px 0" }}>
                  <CheckCircle2 className="w-10 h-10" style={{ color: "#157347" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <button
                    type="button"
                    className="aca-auth-submit"
                    onClick={() => { setIsEmailSent(false); form.reset(); }}
                    style={{ background: "#ffffff", color: "#151619", border: "1px solid rgba(21, 22, 25, 0.16)", boxShadow: "none" }}
                  >
                    Try another email
                  </button>
                  <Link to="/auth?mode=login" style={{ textAlign: "center", fontSize: 13, color: "#686863" }}>
                    <ArrowLeft style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} />
                    Back to sign in
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h1>Reset your <em>password</em>.</h1>
                <p className="aca-auth-sub">Enter your email and we'll send you a reset link.</p>
                <form className="aca-auth-form" onSubmit={form.handleSubmit(handleSubmit)}>
                  <div>
                    <label htmlFor="email">Email</label>
                    <input id="email" type="email" placeholder="you@company.com" {...form.register("email")} disabled={isLoading} />
                    {form.formState.errors.email && <div className="aca-auth-error">{form.formState.errors.email.message}</div>}
                  </div>
                  <button type="submit" className="aca-auth-submit" disabled={isLoading}>
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send reset link →"}
                  </button>
                </form>
                <div className="aca-auth-foot">
                  <Link to="/auth?mode=login">
                    <ArrowLeft style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} />
                    Back to sign in
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
