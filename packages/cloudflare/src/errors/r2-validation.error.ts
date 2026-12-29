import {ValidationError} from "@pristine-ts/common";
import {CloudflareErrorCode} from "./cloudflare-error-code.enum";

/**
 * Thrown when caller-supplied parameters to an R2 operation violate R2/SigV4 constraints
 * (for example presigned URL expiry outside 1..604800 seconds or invalid multipart part numbers).
 */
export class CloudflareR2ValidationError extends ValidationError {
  public constructor(message: string, details?: Record<string, unknown>) {
    super(message, {
      code: CloudflareErrorCode.R2ValidationFailed,
      details,
    });
  }
}
