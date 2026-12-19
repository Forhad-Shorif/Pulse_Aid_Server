import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors/app-error.js";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

// First bytes each real image format must start with, so a renamed non-image
// file cannot slip through MIME-only validation.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IMAGE_SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(PNG_SIGNATURE),
  "image/webp": (b) =>
    b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

// Validates the raw avatar body (declared MIME, size, real file signature)
// before any bytes are sent to ImageBB.
export function validateAvatarFile(buffer: Buffer, contentType: string): void {
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const signatureCheck = IMAGE_SIGNATURES[mime];

  if (!signatureCheck) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Only JPG, PNG or WebP images are allowed.");
  }
  if (buffer.length === 0) {
    throw new AppError(400, "INVALID_UPLOAD", "The selected avatar file is empty.");
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw new AppError(413, "FILE_TOO_LARGE", "Avatar image must be 2 MB or smaller.");
  }
  if (!signatureCheck(buffer)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "The selected file is not a valid image.");
  }
}

// Sends the validated bytes to ImageBB with the server-only API key and
// returns the hosted URL string that gets saved on the user record.
export async function uploadAvatarToImageBB(buffer: Buffer): Promise<string> {
  const apiKey = env.NEXT_PUBLIC_IMGBB_API_KEY;
  if (!apiKey) {
    throw new AppError(
      503,
      "UPLOAD_NOT_CONFIGURED",
      "Avatar upload is not configured on the server.",
    );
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
