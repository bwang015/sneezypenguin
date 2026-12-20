export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const TYPES = {
  "image/webp": { ext: "webp", mime: "image/webp" },
  "image/png": { ext: "png", mime: "image/png" },
  "image/jpeg": { ext: "jpg", mime: "image/jpeg" }
};

export function mediaBound(env) {
  return Boolean(env && env.MEDIA && typeof env.MEDIA.get === "function" && typeof env.MEDIA.put === "function");
}

export function mediaUnavailable() {
  return { error: "Media storage is not configured", status: 503 };
}

export function pageImageKey(bookId, pageNum, ext) {
  return `books/${bookId}/pages/${pageNum}.${ext}`;
}

export function gatedPageImageUrl(bookId, pageNum, updatedAt) {
  const path = `/api/books/${encodeURIComponent(bookId)}/pages/${encodeURIComponent(String(pageNum))}/image`;
  if (!updatedAt) return path;
  return `${path}?v=${encodeURIComponent(updatedAt)}`;
}

export function isGatedPageImageUrl(value) {
  return typeof value === "string" && /^\/api\/books\/[^/]+\/pages\/[^/]+\/image(?:\?|$)/.test(value);
}

export function normalizeContentType(header) {
  if (!header) return "";
  return String(header).split(";")[0].trim().toLowerCase();
}

export function allowedImageType(contentType) {
  return TYPES[normalizeContentType(contentType)] || null;
}

export function detectImageKind(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return "image/webp";
  }
  return null;
}

export function validateImageUpload(contentType, bytes) {
  const declared = allowedImageType(contentType);
  if (!declared) {
    return { ok: false, status: 415, error: "Unsupported image type" };
  }
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, status: 415, error: "Unsupported image type" };
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, error: "Image is too large" };
  }
  const detected = detectImageKind(bytes);
  if (!detected || detected !== declared.mime) {
    return { ok: false, status: 415, error: "Unsupported image type" };
  }
  return { ok: true, mime: declared.mime, ext: declared.ext };
}

export function validateExternalHttpsUrl(value, { allowGatedPath = false } = {}) {
  if (value == null) return { ok: true, url: null };
  const raw = String(value).trim();
  if (!raw) return { ok: true, url: null };
  if (allowGatedPath && isGatedPageImageUrl(raw)) {
    return { ok: true, url: raw, gated: true };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "URL must use https://" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "URL must use https://" };
  }
  return { ok: true, url: raw };
}

export function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch || !etag) return false;
  const wanted = String(etag).trim();
  return String(ifNoneMatch)
    .split(",")
    .map((part) => part.trim())
    .some((part) => part === "*" || part === wanted || part === `W/${wanted}` || `W/${part}` === wanted);
}

export function publicPagePayload(bookId, page, { admin = false } = {}) {
  const hasImage = Boolean(page.image_key || page.image_url);
  let imageUrl = page.image_url || null;
  if (page.image_key) {
    imageUrl = gatedPageImageUrl(bookId, page.page_num, page.image_updated_at);
  }
  const out = {
    book_id: page.book_id,
    page_num: page.page_num,
    image_url: imageUrl,
    has_image: hasImage,
    text: page.text
  };
  if (admin) {
    out.image_key = page.image_key || null;
    out.image_content_type = page.image_content_type || null;
    out.image_updated_at = page.image_updated_at || null;
  }
  return out;
}
