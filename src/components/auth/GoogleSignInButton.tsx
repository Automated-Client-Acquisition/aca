import { useEffect, useRef, useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

interface GoogleSignInButtonProps {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
  /** Rendered button width in px (Google caps it at 400). */
  width?: number;
}

export function GoogleSignInButton({ onSuccess, onError, width = 300 }: GoogleSignInButtonProps) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const nonceRef = useRef<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const callbacks = useRef({ onSuccess, onError });

  useEffect(() => {
    callbacks.current = { onSuccess, onError };
  }, [onSuccess, onError]);

  // Generate a secure nonce for token verification
  const generateNonce = useCallback(async () => {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    const nonce = Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
    nonceRef.current = nonce;

    // Hash the nonce with SHA-256 for Google
    const encoder = new TextEncoder();
    const data = encoder.encode(nonce);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }, []);

  useEffect(() => {
    if (!clientId) return;

    // Only authentication screens need GIS; avoid loading it on every public page.
    if (!window.google && !document.querySelector('script[src="https://accounts.google.com/gsi/client"]')) {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      document.head.appendChild(script);
    }

    let isMounted = true;
    let checkInterval: NodeJS.Timeout | null = null;
    let loadTimeout: ReturnType<typeof setTimeout> | null = null;
    let resizeObserver: ResizeObserver | undefined;

    const handleCredentialResponse = async (response: google.accounts.id.CredentialResponse) => {
      if (!isMounted) return;

      setIsLoading(true);
      try {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: response.credential,
          nonce: nonceRef.current,
        });

        if (error) throw error;
        if (isMounted) {
          callbacks.current.onSuccess?.();
        }
      } catch (error) {
        if (isMounted) {
          callbacks.current.onError?.(error as Error);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    const initButton = (hashedNonce: string) => {
      if (!window.google || !buttonRef.current || !isMounted) return;

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredentialResponse,
        nonce: hashedNonce,
        use_fedcm_for_prompt: true,
      });

      let renderedWidth = 0;
      const render = () => {
        if (!containerRef.current || !buttonRef.current) return;
        const nextWidth = Math.min(width, 400, containerRef.current.clientWidth);
        if (!nextWidth || nextWidth === renderedWidth) return;
        renderedWidth = nextWidth;
        buttonRef.current.replaceChildren();
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          locale: "en",
          shape: "rectangular",
          width: nextWidth,
        });
      };
      render();
      if (containerRef.current && typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(render);
        resizeObserver.observe(containerRef.current);
      }
    };

    const initializeGoogle = async () => {
      const hashedNonce = await generateNonce();
      if (!isMounted) return;

      // Wait for Google script to load
      if (!window.google) {
        checkInterval = setInterval(() => {
          if (window.google && isMounted) {
            if (checkInterval) clearInterval(checkInterval);
            if (loadTimeout) clearTimeout(loadTimeout);
            initButton(hashedNonce);
          }
        }, 100);

        // Timeout after 10 seconds
        loadTimeout = setTimeout(() => {
          if (checkInterval) clearInterval(checkInterval);
          if (isMounted) console.error("Google Identity Services failed to load");
        }, 10000);
      } else {
        initButton(hashedNonce);
      }
    };

    initializeGoogle();

    return () => {
      isMounted = false;
      if (checkInterval) clearInterval(checkInterval);
      if (loadTimeout) clearTimeout(loadTimeout);
      resizeObserver?.disconnect();
    };
  }, [clientId, generateNonce, width]);

  if (!clientId) return null;

  return (
    <div ref={containerRef} className="w-full min-w-0 flex justify-center min-h-[44px] items-center" aria-busy={isLoading}>
      <div ref={buttonRef} hidden={isLoading} />
      {isLoading && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-sm">Signing in...</span>
        </div>
      )}
    </div>
  );
}
