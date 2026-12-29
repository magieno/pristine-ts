import {PristineError, PristineErrorKind} from "@pristine-ts/common";
import {CloudflareErrorCode} from "./cloudflare-error-code.enum";

/**
 * Thrown when a Cloudflare R2 API operation fails or returns partial errors (for example
 * when `DeleteObjects` reports per-key errors in its response).
 */
export class CloudflareR2RequestError extends PristineError {
  public constructor(
    public readonly operation: string,
    message: string,
    originalError?: unknown,
    details?: Record<string, unknown>,
  ) {
    super(message, {
      code: CloudflareErrorCode.R2RequestFailed,
      kind: PristineErrorKind.SystemError,
      cause: originalError instanceof Error ? originalError : undefined,
      details: {operation, ...details},
    });
  }
}
