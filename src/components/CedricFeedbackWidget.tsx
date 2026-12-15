// ACA Cloud feedback widget is not shipped in self-hosted builds.
export function openCedricFeedbackWidget(_kind?: "idea" | "bug" | "question") {
  if (typeof window !== "undefined") window.location.assign("/support");
}
export function CedricFeedbackWidget() {
  return null;
}
