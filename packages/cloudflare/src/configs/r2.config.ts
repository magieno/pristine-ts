import {R2Jurisdiction} from "../enums/r2-jurisdiction.enum";

/**
 * Configuration describing a single Cloudflare R2 account/connection instance.
 *
 * The default instance is resolved from `CloudflareModule`'s configuration parameters
 * (`CloudflareConfigurationKeys`). Additional named instances can be supplied by registering
 * custom `@tag("R2ConfigProviderInterface")` implementations keyed by `instanceName`.
 */
export interface R2Config {
  /**
   * Unique identifier for this R2 instance (for example `"default"`, `"artifacts"`, `"backups"`).
   */
  instanceName: string;

  /**
   * Cloudflare account ID used to derive the R2 S3 API endpoint when `endpoint` is not set.
   */
  accountId?: string;

  /**
   * R2 S3 API access key ID.
   */
  accessKeyId: string;

  /**
   * R2 S3 API secret access key.
   */
  secretAccessKey: string;

  /**
   * Optional default bucket name associated with this instance.
   */
  defaultBucket?: string;

  /**
   * R2 jurisdiction (`"default" | "eu" | "fedramp"`). Defaults to `"default"`.
   * Ignored when an explicit `endpoint` override is provided.
   */
  jurisdiction?: R2Jurisdiction;

  /**
   * Optional custom S3-compatible endpoint override (for local development/testing against
   * SeaweedFS, MinIO, etc.).
   */
  endpoint?: string;

  /**
   * Optional public custom domain base URL (for example `"https://cdn.example.com"`) used
   * by `getPublicUrl`.
   */
  publicBaseUrl?: string;

  /**
   * Optional AWS SDK region override. Always defaults to `"auto"` as required by Cloudflare R2.
   */
  region?: string;

  /**
   * Optional path-style addressing flag passed to `@aws-sdk/client-s3` (useful for local
   * S3-compatible emulators such as MinIO or SeaweedFS).
   */
  forcePathStyle?: boolean;
}
