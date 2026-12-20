export const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const MAX_AVATAR_DATA_URL_LENGTH = 600_000;

export function extractUserWidgetsObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export function extractSafeAvatarUrl(rawWidgets: unknown): string | null {
  const widgets = extractUserWidgetsObject(rawWidgets);
  const val = widgets.avatarUrl;
  if (
    typeof val === 'string' &&
    val.length <= MAX_AVATAR_DATA_URL_LENGTH &&
    SAFE_IMAGE_DATA_URL_RE.test(val)
  ) {
    return val;
  }
  return null;
}
