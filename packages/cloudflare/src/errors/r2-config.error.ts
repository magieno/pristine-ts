import {ConfigError} from "@pristine-ts/common";
import {CloudflareErrorCode} from "./cloudflare-error-code.enum";

/**
 * Thrown when a Cloudflare R2 instance configuration is missing, unknown, or invalid.
 */
export class CloudflareR2ConfigError extends ConfigError {
  public constructor(
    message: string,
    code: CloudflareErrorCode = CloudflareErrorCode.R2ConfigInvalid,
    details?: Record<string, unknown>,
  ) {
    super(message, {
      code,
      details,
    });
  }
}
