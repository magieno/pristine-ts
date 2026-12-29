import {injectConfig, moduleScoped, tag} from "@pristine-ts/common";
import {injectable, injectAll} from "tsyringe";
import {CloudflareConfigurationKeys} from "../cloudflare.configuration-keys";
import {CloudflareModuleKeyname} from "../cloudflare.module.keyname";
import {DEFAULT_R2_INSTANCE_NAME, R2ConfigProviderToken, R2ConfigToken} from "../cloudflare.tokens";
import {R2Config} from "../configs/r2.config";
import {R2Jurisdiction, R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {R2ConfigProviderInterface} from "../interfaces/r2-config-provider.interface";

/**
 * Default `R2ConfigProviderInterface` registered by `CloudflareModule`.
 *
 * Resolves named R2 instances from two sources (in priority order):
 * 1. Static `R2Config` objects registered under `R2ConfigToken` via `providerRegistrations`.
 * 2. Module-level `CloudflareConfigurationKeys` (`pristine.cloudflare.*`) for the `"default"`
 *    instance when at least one R2 configuration parameter is set.
 */
@tag(R2ConfigProviderToken)
@moduleScoped(CloudflareModuleKeyname)
@injectable()
export class DefaultR2ConfigProvider implements R2ConfigProviderInterface {
  private readonly registeredConfigs: R2Config[];

  public constructor(
    @injectConfig(CloudflareConfigurationKeys.AccountId) private readonly accountId: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2AccessKeyId) private readonly accessKeyId: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2SecretAccessKey) private readonly secretAccessKey: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2DefaultBucket) private readonly defaultBucket: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2Jurisdiction) private readonly jurisdiction: R2Jurisdiction = R2JurisdictionEnum.Default,
    @injectConfig(CloudflareConfigurationKeys.R2Endpoint) private readonly endpoint: string = "",
    @injectConfig(CloudflareConfigurationKeys.R2PublicBaseUrl) private readonly publicBaseUrl: string = "",
    @injectAll(R2ConfigToken, {isOptional: true}) r2Configs: R2Config[] = [],
  ) {
    this.registeredConfigs = r2Configs ?? [];
  }

  public supports(instanceName: string): boolean {
    if (this.findRegisteredConfig(instanceName) !== undefined) {
      return true;
    }

    return instanceName === DEFAULT_R2_INSTANCE_NAME && this.hasModuleLevelDefaultConfig();
  }

  public getR2Config(instanceName: string): R2Config {
    const registered = this.findRegisteredConfig(instanceName);
    if (registered !== undefined) {
      return registered;
    }

    if (instanceName === DEFAULT_R2_INSTANCE_NAME && this.hasModuleLevelDefaultConfig()) {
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

  private findRegisteredConfig(instanceName: string): R2Config | undefined {
    // Search in reverse so later provider registrations override earlier ones for the same name.
    for (let i = this.registeredConfigs.length - 1; i >= 0; i--) {
      if (this.registeredConfigs[i].instanceName === instanceName) {
        return this.registeredConfigs[i];
      }
    }
    return undefined;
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
