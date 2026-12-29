import {injectConfig, moduleScoped, tag} from "@pristine-ts/common";
import {injectable} from "tsyringe";
import {CloudflareConfigurationKeys} from "../cloudflare.configuration-keys";
import {CloudflareModuleKeyname} from "../cloudflare.module.keyname";
import {DEFAULT_R2_INSTANCE_NAME, R2ConfigProviderToken} from "../cloudflare.tokens";
import {R2Config} from "../configs/r2.config";
import {R2Jurisdiction, R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {R2ConfigProviderInterface} from "../interfaces/r2-config-provider.interface";

/**
 * Default `R2ConfigProviderInterface` registered by `CloudflareModule`.
 *
 * Resolves the `"default"` R2 instance from module-level `CloudflareConfigurationKeys`
 * (`pristine.cloudflare.*`) when at least one R2 configuration parameter is set.
 * For multi-instance / multi-bucket apps, register an additional `@tag("R2ConfigProviderInterface")`
 * provider that resolves each `instanceName` from your application's configuration.
 */
@tag(R2ConfigProviderToken)
@moduleScoped(CloudflareModuleKeyname)
@injectable()
export class DefaultR2ConfigProvider implements R2ConfigProviderInterface {
  public constructor(
    @injectConfig(CloudflareConfigurationKeys.AccountId) private readonly accountId: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2AccessKeyId) private readonly accessKeyId: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2SecretAccessKey) private readonly secretAccessKey: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2DefaultBucket) private readonly defaultBucket: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2Jurisdiction) private readonly jurisdiction: R2Jurisdiction = R2JurisdictionEnum.Default,
    @injectConfig(CloudflareConfigurationKeys.R2Endpoint) private readonly endpoint: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2PublicBaseUrl) private readonly publicBaseUrl: string = "",
  ) {
  }

  public supports(instanceName: string): boolean {
    return instanceName === DEFAULT_R2_INSTANCE_NAME && this.hasModuleLevelDefaultConfig();
  }

  public getR2Config(instanceName: string): R2Config {
    if (this.supports(instanceName)) {
      const normalizedJurisdiction = (this.jurisdiction?.trim() || R2JurisdictionEnum.Default) as R2Jurisdiction;
      return {
        instanceName: DEFAULT_R2_INSTANCE_NAME,
        accountId: this.accountId?.trim() || undefined,
        accessKeyId: this.accessKeyId?.trim() ?? "",
        secretAccessKey: this.secretAccessKey?.trim() ?? "",
        defaultBucket: this.defaultBucket?.trim() || undefined,
        jurisdiction: normalizedJurisdiction,
        endpoint: this.endpoint?.trim() || undefined,
        publicBaseUrl: this.publicBaseUrl?.trim() || undefined,
      };
    }

    throw new CloudflareR2ConfigError(
      `The Cloudflare R2 config for instance '${instanceName}' does not exist.`,
      CloudflareErrorCode.R2InstanceNotFound,
      {instanceName},
    );
  }

  private hasModuleLevelDefaultConfig(): boolean {
    return Boolean(
      this.accountId?.trim()
      || this.endpoint?.trim()
      || this.accessKeyId?.trim()
      || this.secretAccessKey?.trim(),
    );
  }
}
