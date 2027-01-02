import {R2Jurisdiction} from "./enums/r2-jurisdiction.enum";

/**
 * Typed configuration keys for `@pristine-ts/cloudflare`. Use these constants with `@injectConfig`
 * for autocomplete + rename safety, instead of typing parameter names as raw strings.
 *
 * ```ts
 * import {injectConfig} from "@pristine-ts/common";
 * import {CloudflareConfigurationKeys} from "@pristine-ts/cloudflare";
 *
 * constructor(@injectConfig(CloudflareConfigurationKeys.AccountId) accountId: string) {}
 * ```
 */
export const CloudflareConfigurationKeys = {
  AccountId: "pristine.cloudflare.accountId",
  R2AccessKeyId: "pristine.cloudflare.r2.accessKeyId",
  R2SecretAccessKey: "pristine.cloudflare.r2.secretAccessKey",
  R2DefaultBucket: "pristine.cloudflare.r2.defaultBucket",
  R2Jurisdiction: "pristine.cloudflare.r2.jurisdiction",
  R2Endpoint: "pristine.cloudflare.r2.endpoint",
  R2PublicBaseUrl: "pristine.cloudflare.r2.publicBaseUrl",
} as const;

/**
 * The expected runtime types for each configuration value defined by `@pristine-ts/cloudflare`.
 * See `AwsConfigurationValueMap` in `@pristine-ts/aws` for the full pattern + caveats.
 */
export interface CloudflareConfigurationValueMap {
  "pristine.cloudflare.accountId": string;
  "pristine.cloudflare.r2.accessKeyId": string;
  "pristine.cloudflare.r2.secretAccessKey": string;
  "pristine.cloudflare.r2.defaultBucket": string;
  "pristine.cloudflare.r2.jurisdiction": R2Jurisdiction;
  "pristine.cloudflare.r2.endpoint": string;
  "pristine.cloudflare.r2.publicBaseUrl": string;
}

/**
 * Augments the global `PristineConfigurationValueMap` (defined in `@pristine-ts/common`)
 * with this package's keys. The `@pristine-ts/eslint-plugin` rule
 * `inject-config-type-match` reads the merged map to enforce parameter types on
 * `@injectConfig` calls.
 */
declare module "@pristine-ts/common" {
  interface PristineConfigurationValueMap extends CloudflareConfigurationValueMap {}
}
