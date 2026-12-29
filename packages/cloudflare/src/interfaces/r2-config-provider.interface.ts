import {R2Config} from "../configs/r2.config";

/**
 * Provider interface for resolving Cloudflare R2 instance configurations by `instanceName`.
 *
 * Register custom providers with `@tag("R2ConfigProviderInterface")` and `@injectable()` to
 * configure multiple R2 accounts or buckets cleanly without mutating a shared singleton.
 */
export interface R2ConfigProviderInterface {
  /**
   * Returns the R2 configuration for `instanceName`.
   */
  getR2Config(instanceName: string): R2Config;

  /**
   * Returns `true` if this provider can resolve configuration for `instanceName`.
   */
  supports(instanceName: string): boolean;
}
