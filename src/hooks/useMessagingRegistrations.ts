import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import type { BrandType, RegistrationForm, RegistrationKind } from "@/lib/twilio-registration";

// messaging_registrations is not in the generated types yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface MessagingRegistration {
  id: string;
  api_key_id: string;
  kind: RegistrationKind;
  brand_type: BrandType | null;
  status: "draft" | "submitting" | "in_review" | "action_needed" | "approved" | "failed" | "cancelled";
  step: string | null;
  form: RegistrationForm;
  sender_ids: string[];
  twilio: Record<string, unknown>;
  last_error: string | null;
  errors: string[];
  submitted_at: string | null;
  approved_at: string | null;
  last_checked_at: string | null;
  created_at: string;
}

async function invoke<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T & { problems?: string[] }> {
  const { data, error } = await supabase.functions.invoke("twilio-onboarding", { body });
  if (error) {
    // supabase-js hides the function's JSON error behind a generic message
    const context = (error as { context?: Response }).context;
    const detail = await Promise.resolve(context?.json?.()).catch(() => null);
    const err = new Error(detail?.error || error.message) as Error & { problems?: string[] };
    err.problems = detail?.problems;
    throw err;
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function useMessagingRegistrations() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["messaging-registrations", currentOrganization?.id],
    queryFn: async (): Promise<MessagingRegistration[]> => {
      const { data, error } = await db
        .from("messaging_registrations")
        .select("id, api_key_id, kind, brand_type, status, step, form, sender_ids, twilio, last_error, errors, submitted_at, approved_at, last_checked_at, created_at")
        .eq("organization_id", currentOrganization!.id)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!currentOrganization,
    refetchInterval: (query) =>
      (query.state.data ?? []).some((r) => r.status === "submitting") ? 10_000 : false,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["messaging-registrations"] });
    queryClient.invalidateQueries({ queryKey: ["messaging-senders"] });
  };
}

export function useSaveRegistration() {
  const { currentOrganization } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (params: {
      registrationId?: string | null; apiKeyId: string; kind: RegistrationKind; brandType: BrandType;
      form: RegistrationForm; senderIds: string[];
    }) =>
      invoke<{ registration_id: string }>({
        action: "save",
        organization_id: currentOrganization!.id,
        registration_id: params.registrationId ?? undefined,
        api_key_id: params.apiKeyId,
        kind: params.kind,
        brand_type: params.brandType,
        form: params.form,
        sender_ids: params.senderIds,
      }),
    onSuccess: invalidate,
    onError: (err: Error) => toast.error(err.message),
  });
}

export function useCheckRegistration() {
  return useMutation({
    mutationFn: (registrationId: string) =>
      invoke<{ problems: string[]; warnings: string[] }>({ action: "check", registration_id: registrationId }),
    onError: (err: Error) => toast.error(err.message),
  });
}

export function useSubmitRegistration() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (registrationId: string) =>
      invoke<{ registration: MessagingRegistration }>({ action: "submit", registration_id: registrationId, acknowledge_fees: true }),
    onSuccess: (data) => {
      invalidate();
      const status = data.registration?.status;
      if (status === "action_needed" || status === "failed") toast.error(data.registration.last_error || "Twilio needs changes");
      else toast.success("Submitted to Twilio. We'll keep checking and move it forward.");
    },
    onError: (err: Error & { problems?: string[] }) =>
      toast.error(err.problems?.length ? `${err.message}: ${err.problems.join("; ")}` : err.message),
  });
}

export function useRefreshRegistration() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (registrationId: string) => invoke({ action: "refresh", registration_id: registrationId }),
    onSuccess: invalidate,
    onError: (err: Error) => toast.error(err.message),
  });
}

export function useCancelRegistration() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (registrationId: string) => invoke({ action: "cancel", registration_id: registrationId }),
    onSuccess: invalidate,
    onError: (err: Error) => toast.error(err.message),
  });
}

// ── WhatsApp senders ──

export function useCreateWhatsAppSender() {
  return useMutation({
    mutationFn: (params: { keyId: string; phone: string; displayName: string; method: "sms" | "voice" }) =>
      invoke<{ sender_sid: string; status: string }>({
        action: "wa_create_sender",
        key_id: params.keyId,
        phone: params.phone,
        display_name: params.displayName,
        verification_method: params.method,
      }),
    onError: (err: Error) => toast.error(err.message),
  });
}

export function useVerifyWhatsAppSender() {
  return useMutation({
    mutationFn: (params: { keyId: string; senderSid: string; code: string }) =>
      invoke<{ status: string }>({ action: "wa_verify_sender", key_id: params.keyId, sender_sid: params.senderSid, code: params.code }),
    onError: (err: Error) => toast.error(err.message),
  });
}

export function useWhatsAppSenderStatus() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (params: { keyId: string; senderSid: string }) =>
      invoke<{ status: string }>({ action: "wa_sender_status", key_id: params.keyId, sender_sid: params.senderSid }),
    onSuccess: (data) => {
      if (data.status === "ONLINE") invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });
}
