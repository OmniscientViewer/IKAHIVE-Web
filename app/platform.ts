export function detectAndroidApp(): boolean {
  if (typeof window === "undefined") return false;
  return /IKAHIVE-Android/i.test(navigator.userAgent || "");
}

export function detectPhoneView(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const hoverNone = window.matchMedia("(hover: none)").matches;
  return mobileUa || iPadOs || (coarsePointer && hoverNone);
}
