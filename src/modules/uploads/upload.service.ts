import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors/app-error.js";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

// Guest funding photos stay well below the avatar limit (512 KB) so mobile
// uploads are fast and a single donor cannot send an oversized image.
export const MAX_FUNDING_IMAGE_BYTES = 512 * 1024;

// First bytes each real image format must start with, so a renamed non-image
// file cannot slip through MIME-only validation.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IMAGE_SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(PNG_SIGNATURE),
  "image/webp": (b) =>
    b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

// Shared image validation: declared MIME type, allowed real signature, non-empty
// body and the route-specific byte cap all have to pass before upload.
function validateImageFile(
  buffer: Buffer,
  contentType: string,
  options: { maxBytes: number; emptyMessage: string; tooLargeMessage: string },
): void {
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const signatureCheck = IMAGE_SIGNATURES[mime];

  if (!signatureCheck) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Only JPG, PNG or WebP images are allowed.");
  }
  if (buffer.length === 0) {
    throw new AppError(400, "INVALID_UPLOAD", options.emptyMessage);
  }
  if (buffer.length > options.maxBytes) {
    throw new AppError(413, "FILE_TOO_LARGE", options.tooLargeMessage);
  }
  if (!signatureCheck(buffer)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "The selected file is not a valid image.");
  }
}

// Validates the raw avatar body (declared MIME, size, real file signature)
// before any bytes are sent to ImageBB.
export function validateAvatarFile(buffer: Buffer, contentType: string): void {
  validateImageFile(buffer, contentType, {
    maxBytes: MAX_AVATAR_BYTES,
    emptyMessage: "The selected avatar file is empty.",
    tooLargeMessage: "Avatar image must be 2 MB or smaller.",
  });
}

// Validates an optional guest funding photo against the smaller 512 KB cap.
export function validateFundingImageFile(buffer: Buffer, contentType: string): void {
  validateImageFile(buffer, contentType, {
    maxBytes: MAX_FUNDING_IMAGE_BYTES,
    emptyMessage: "The selected image is empty.",
    tooLargeMessage: "Image must be 512 KB or smaller.",
  });
}

// Sends validated image bytes to ImageBB with the server-only API key and
// returns the hosted URL string; shared by avatar and funding photo uploads.
async function uploadImageToImageBB(
  buffer: Buffer,
  notConfiguredMessage: string,
): Promise<string> {
  const apiKey = env.NEXT_PUBLIC_IMGBB_API_KEY;
  if (!apiKey) {
    throw new AppError(503, "UPLOAD_NOT_CONFIGURED", notConfiguredMessage);
  }

  const form = new FormData();
  form.append("image", buffer.toString("base64"));

  let response: Response;
  try {
    response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new AppError(
      502,
      "UPLOAD_FAILED",
      "Could not reach the image service. Please try again.",
    );
  }

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: { url?: string; display_url?: string };
  } | null;
  const url = payload?.data?.display_url ?? payload?.data?.url;
  if (!response.ok || !payload?.success || !url) {
    throw new AppError(502, "UPLOAD_FAILED", "Image upload failed. Please try again.");
  }

  return url;
}

// Avatar upload entry point; keeps the original user-facing error wording.
export function uploadAvatarToImageBB(buffer: Buffer): Promise<string> {
  return uploadImageToImageBB(buffer, "Avatar upload is not configured on the server.");
}

// Guest funding photo entry point; uploaded before checkout and stored as a URL.
export function uploadFundingImageToImageBB(buffer: Buffer): Promise<string> {
  return uploadImageToImageBB(buffer, "Image upload is not configured on the server.");
}
