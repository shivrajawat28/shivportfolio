import path from 'path';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function validateImageUpload(
  buffer: Buffer,
  mimeType: string,
  originalName: string
): { valid: true; normalizedExt: string; mimeType: string } | { valid: false; error: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded image is empty.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { valid: false, error: 'Image exceeds maximum size of 5 MB.' };
  }

  const ext = path.extname(originalName || '').toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    return {
      valid: false,
      error: 'Unsupported image extension. Allowed: .jpg, .jpeg, .png, .webp.',
    };
  }

  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: 'Unsupported image MIME type. Allowed: image/jpeg, image/png, image/webp.',
    };
  }

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    return {
      valid: false,
      error: 'File content does not match declared image format.',
    };
  }

  return { valid: true, normalizedExt: ext, mimeType };
}

export function validatePdfUpload(
  buffer: Buffer,
  mimeType: string,
  originalName: string
): { valid: true } | { valid: false; error: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded PDF is empty.' };
  }
  if (buffer.length > MAX_PDF_BYTES) {
    return { valid: false, error: 'PDF exceeds maximum size of 10 MB.' };
  }

  const ext = path.extname(originalName || '').toLowerCase();
  if (ext !== '.pdf') {
    return { valid: false, error: 'Only .pdf files are allowed for resumes.' };
  }

  if (mimeType !== 'application/pdf') {
    return { valid: false, error: 'Invalid MIME type. Expected application/pdf.' };
  }

  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    return { valid: false, error: 'Invalid PDF signature header.' };
  }

  return { valid: true };
}

export function isValidEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function sanitizeOptionalHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'item'
  );
}
