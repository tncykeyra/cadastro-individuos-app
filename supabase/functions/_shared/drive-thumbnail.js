const DRIVE_THUMBNAIL_HOSTS = Object.freeze([
  "lh3.googleusercontent.com",
]);

const MAX_DRIVE_THUMBNAIL_BYTES = 2 * 1024 * 1024;
const DRIVE_CARD_THUMBNAIL_VERSION = "2";

function isAllowedDriveThumbnailUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      (DRIVE_THUMBNAIL_HOSTS.includes(host) || host.endsWith(".googleusercontent.com"));
  } catch {
    return false;
  }
}

/**
 * Google Drive's thumbnailLink is short-lived and is commonly returned with
 * a small size suffix such as "=s220". Request a larger rendition first,
 * then try the exact short-lived URL returned by Drive. This is intentionally
 * best-effort: the official API contract only promises thumbnailLink, so the
 * original Drive thumbnail remains the compatibility fallback.
 */
export function getDriveThumbnailCandidates(value, size = 1024) {
  if (!isAllowedDriveThumbnailUrl(value)) return [];
  try {
    const original = new URL(String(value));
    const resized = new URL(original.href);
    const sizeSuffix = /(?:=s\d+|=w\d+-h\d+)(?:-[a-z0-9-]+)?$/i;
    if (sizeSuffix.test(resized.pathname)) {
      resized.pathname = resized.pathname.replace(sizeSuffix, "=s" + String(size));
      return [...new Set([resized.href, original.href])];
    }
    return [original.href];
  } catch {
    return [];
  }
}

async function readImageResponse(response) {
  if (!response?.ok) return null;
  const contentType = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const declaredSize = Number(response.headers.get("Content-Length") || 0);
  if (!contentType.startsWith("image/") || contentType === "image/svg+xml" ||
      (declaredSize && declaredSize > MAX_DRIVE_THUMBNAIL_BYTES)) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_DRIVE_THUMBNAIL_BYTES) return null;
  return { bytes, contentType };
}

function isDriveFileId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(value);
}

/**
 * Resolve a private card thumbnail without ever downloading the original
 * file as a list fallback. New uploads have an app-managed 960px Drive file;
 * older Drive files use Drive's own short-lived thumbnailLink.
 */
export async function fetchPrivateDriveCardThumbnail({ fileId, accessToken, driveFetch }) {
  if (!isDriveFileId(fileId) || typeof driveFetch !== "function") return null;

  try {
    const metadataUrl = "https://www.googleapis.com/drive/v3/files/" +
      encodeURIComponent(fileId) + "?fields=appProperties,thumbnailLink,thumbnailVersion";
    const metadataResponse = await driveFetch(metadataUrl, accessToken);
    if (!metadataResponse.ok) return null;
    const metadata = await metadataResponse.json().catch(() => ({}));
    const appProperties = metadata?.appProperties && typeof metadata.appProperties === "object"
      ? metadata.appProperties
      : {};
    const customThumbnailId = String(appProperties.cadastroCardThumbnailId || "");

    if (isDriveFileId(customThumbnailId)) {
      const thumbnailMetadataUrl = "https://www.googleapis.com/drive/v3/files/" +
        encodeURIComponent(customThumbnailId) + "?fields=appProperties,mimeType,size";
      const thumbnailMetadataResponse = await driveFetch(thumbnailMetadataUrl, accessToken);
      if (thumbnailMetadataResponse.ok) {
        const thumbnailMetadata = await thumbnailMetadataResponse.json().catch(() => ({}));
        const linkedOriginal = String(thumbnailMetadata?.appProperties?.cadastroCardThumbnailOf || "");
        const declaredType = String(thumbnailMetadata?.mimeType || "").toLowerCase();
        if (linkedOriginal === fileId && ["image/webp", "image/jpeg", "image/png"].includes(declaredType)) {
          const customImageResponse = await driveFetch(
            "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(customThumbnailId) + "?alt=media",
            accessToken,
          );
          const image = await readImageResponse(customImageResponse);
          if (image) {
            return {
              ...image,
              source: "drive-app-thumbnail",
              version: String(appProperties.cadastroCardThumbnailVersion || DRIVE_CARD_THUMBNAIL_VERSION),
            };
          }
        }
      }
    }

    const thumbnailLink = typeof metadata?.thumbnailLink === "string" ? metadata.thumbnailLink : "";
    for (const candidate of getDriveThumbnailCandidates(thumbnailLink)) {
      const thumbnailResponse = await driveFetch(candidate, accessToken);
      const image = await readImageResponse(thumbnailResponse);
      if (image) {
        return {
          ...image,
          source: "drive-thumbnail-link",
          version: String(metadata?.thumbnailVersion || ""),
        };
      }
    }
  } catch {
    // The list must not fall back to alt=media. The detail route still serves
    // the original image when the operator opens the full record.
  }
  return null;
}
