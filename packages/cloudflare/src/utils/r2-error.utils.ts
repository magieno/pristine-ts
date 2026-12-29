/**
 * Stateless utility for classifying AWS SDK v3 / Cloudflare R2 error responses.
 */
export class R2ErrorUtils {
  /**
   * Returns `true` when `error` represents an S3/R2 404 Not Found error (for example from
   * `HeadObjectCommand`).
   */
  public static isNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== "object") {
      return false;
    }

    const candidate = error as {
      name?: string;
      Code?: string;
      code?: string;
      $metadata?: {httpStatusCode?: number};
    };

    if (candidate.$metadata?.httpStatusCode === 404) {
      return true;
    }

    const errorName = candidate.name ?? candidate.Code ?? candidate.code;
    return errorName === "NotFound" || errorName === "NoSuchKey";
  }
}
