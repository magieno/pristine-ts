import {CloudflareR2ValidationError} from "../errors/r2-validation.error";

/**
 * Stateless validation and formatting helpers for Cloudflare R2 presigned URLs and
 * multipart upload operations.
 */
export class R2PresignUtils {
  public static readonly DEFAULT_EXPIRES_IN_SECONDS = 300;
  public static readonly MIN_EXPIRES_IN_SECONDS = 1;
  public static readonly MAX_EXPIRES_IN_SECONDS = 604800; // 7 days (SigV4 maximum)
  public static readonly MIN_PART_NUMBER = 1;
  public static readonly MAX_PART_NUMBER = 10000; // S3/R2 multipart maximum

  /**
   * Validates presigned URL expiration against Cloudflare R2's SigV4 bounds (`1` to `604800`
   * seconds) and returns the effective expiration in seconds.
   */
  public static validateExpiresInSeconds(expiresInSeconds?: number): number {
    const resolved = expiresInSeconds ?? R2PresignUtils.DEFAULT_EXPIRES_IN_SECONDS;

    if (
      typeof resolved !== "number"
      || !Number.isInteger(resolved)
      || resolved < R2PresignUtils.MIN_EXPIRES_IN_SECONDS
      || resolved > R2PresignUtils.MAX_EXPIRES_IN_SECONDS
    ) {
      throw new CloudflareR2ValidationError(
        `Presigned URL expiry must be an integer between ${R2PresignUtils.MIN_EXPIRES_IN_SECONDS} and ${R2PresignUtils.MAX_EXPIRES_IN_SECONDS} seconds (got ${String(resolved)}).`,
        {
          expiresInSeconds: resolved,
          min: R2PresignUtils.MIN_EXPIRES_IN_SECONDS,
          max: R2PresignUtils.MAX_EXPIRES_IN_SECONDS,
        },
      );
    }

    return resolved;
  }

  /**
   * Validates an S3/R2 multipart part number (integer between `1` and `10000`).
   */
  public static validatePartNumber(partNumber: number): number {
    if (
      typeof partNumber !== "number"
      || !Number.isInteger(partNumber)
      || partNumber < R2PresignUtils.MIN_PART_NUMBER
      || partNumber > R2PresignUtils.MAX_PART_NUMBER
    ) {
      throw new CloudflareR2ValidationError(
        `Multipart part number must be an integer between ${R2PresignUtils.MIN_PART_NUMBER} and ${R2PresignUtils.MAX_PART_NUMBER} (got ${String(partNumber)}).`,
        {
          partNumber,
          min: R2PresignUtils.MIN_PART_NUMBER,
          max: R2PresignUtils.MAX_PART_NUMBER,
        },
      );
    }

    return partNumber;
  }

  /**
   * Formats a safe RFC 6266 `Content-Disposition: attachment` header value for a
   * caller-provided download filename.
   *
   * - Strips ASCII control characters (`\r`, `\n`, `\0`, `0x00-0x1F`, `0x7F`) to prevent
   *   header injection.
   * - Replaces path separators (`/` and `\`) with `_` to prevent path traversal.
   * - Removes double quotes (`"`) so the quoted `filename="..."` parameter cannot be broken.
   * - Emits an RFC 5987 `filename*=UTF-8''...` parameter alongside an ASCII fallback when
   *   non-ASCII characters are present.
   */
  public static formatContentDisposition(downloadFileName: string): string {
    // Strip ASCII control characters (including CR, LF, NUL) to prevent header injection.
    const withoutControls = downloadFileName.replace(/[\u0000-\u001F\u007F]/g, "");
    // Replace path separators and strip double quotes to keep the quoted parameter safe.
    const sanitized = withoutControls
      .replace(/[/\\]/g, "_")
      .replace(/"/g, "")
      .trim();

    if (sanitized.length === 0) {
      return 'attachment; filename="download"';
    }

    const isPrintableAscii = /^[\x20-\x7E]+$/.test(sanitized);
    if (isPrintableAscii) {
      return `attachment; filename="${sanitized}"`;
    }

    const asciiFallback = sanitized.replace(/[^\x20-\x7E]/g, "_").trim() || "download";
    const encodedRfc5987 = encodeURIComponent(sanitized).replace(
      /['()*]/g,
      (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase(),
    );

    return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedRfc5987}`;
  }
}
