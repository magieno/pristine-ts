import {R2Config} from "../configs/r2.config";
import {R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";

/**
 * Stateless utilities for deriving and validating Cloudflare R2 S3 endpoints, regions, and
 * public custom-domain URLs.
 */
export class R2EndpointUtils {
  private static readonly INVALID_ACCOUNT_ID_PATTERN = /[\s/\\?#@:]/;

  /**
   * Resolves the R2 S3 API endpoint from an explicit `endpoint` override or from
   * `accountId` + `jurisdiction`.
   */
  public static resolveEndpoint(config: Pick<R2Config, "accountId" | "jurisdiction" | "endpoint">): string {
    const customEndpoint = config.endpoint?.trim();
    if (customEndpoint) {
      let parsed: URL;
      try {
        parsed = new URL(customEndpoint);
      } catch {
        throw new CloudflareR2ConfigError(
          `Invalid Cloudflare R2 endpoint URL: '${customEndpoint}'.`,
          CloudflareErrorCode.R2ConfigInvalid,
        );
      }

      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new CloudflareR2ConfigError(
          `Cloudflare R2 endpoint URL must use http or https protocol: '${customEndpoint}'.`,
          CloudflareErrorCode.R2ConfigInvalid,
        );
      }

      return customEndpoint.replace(/\/+$/, "");
    }

    const accountId = config.accountId?.trim();
    if (!accountId) {
      throw new CloudflareR2ConfigError(
        "Cloudflare R2 requires either 'accountId' or an explicit 'endpoint' override.",
        CloudflareErrorCode.R2ConfigInvalid,
      );
    }

    if (R2EndpointUtils.INVALID_ACCOUNT_ID_PATTERN.test(accountId)) {
      throw new CloudflareR2ConfigError(
        `Invalid Cloudflare R2 accountId '${accountId}'.`,
        CloudflareErrorCode.R2ConfigInvalid,
      );
    }

    const rawJurisdiction = (config.jurisdiction ?? R2JurisdictionEnum.Default).trim() || R2JurisdictionEnum.Default;

    switch (rawJurisdiction) {
      case R2JurisdictionEnum.Default:
        return `https://${accountId}.r2.cloudflarestorage.com`;
      case R2JurisdictionEnum.Eu:
        return `https://${accountId}.eu.r2.cloudflarestorage.com`;
      case R2JurisdictionEnum.Fedramp:
        return `https://${accountId}.fedramp.r2.cloudflarestorage.com`;
      default:
        throw new CloudflareR2ConfigError(
          `Unsupported Cloudflare R2 jurisdiction '${rawJurisdiction}'. Expected one of: default, eu, fedramp.`,
          CloudflareErrorCode.R2ConfigInvalid,
          {jurisdiction: rawJurisdiction},
        );
    }
  }

  /**
   * Resolves the AWS SDK region for an R2 client. Defaults to `"auto"` as required by R2.
   */
  public static resolveRegion(config: Pick<R2Config, "region">): string {
    const customRegion = config.region?.trim();
    return customRegion && customRegion.length > 0 ? customRegion : "auto";
  }

  /**
   * Joins a configured `publicBaseUrl` and an object `key` cleanly without double slashes.
   */
  public static joinPublicUrl(publicBaseUrl: string, key: string): string {
    const trimmedBase = publicBaseUrl.trim();
    if (!trimmedBase) {
      throw new CloudflareR2ConfigError(
        "Cannot build public URL because 'publicBaseUrl' is empty.",
        CloudflareErrorCode.R2ConfigInvalid,
      );
    }

    const normalizedBase = trimmedBase.replace(/\/+$/, "");
    const normalizedKey = key.replace(/^\/+/, "");

    return normalizedKey.length > 0 ? `${normalizedBase}/${normalizedKey}` : normalizedBase;
  }
}
