import {CommonModule, ModuleInterface} from "@pristine-ts/common";
import {ConfigurationModule, EnumResolver, EnvironmentVariableResolver} from "@pristine-ts/configuration";
import {CoreModule} from "@pristine-ts/core";
import {LoggingModule} from "@pristine-ts/logging";
import {CloudflareConfigurationKeys} from "./cloudflare.configuration-keys";
import {CloudflareModuleKeyname} from "./cloudflare.module.keyname";
import {R2JurisdictionEnum} from "./enums/r2-jurisdiction.enum";

export * from "./clients/clients";
export * from "./config-providers/config-providers";
export * from "./configs/configs";
export * from "./enums/enums";
export * from "./errors/errors";
export * from "./interfaces/interfaces";
export * from "./mappers/mappers";
export * from "./utils/utils";

export * from "./cloudflare.configuration-keys";
export * from "./cloudflare.module.keyname";
export * from "./cloudflare.tokens";

export const CloudflareModule: ModuleInterface = {
  keyname: CloudflareModuleKeyname,
  importModules: [
    CommonModule,
    ConfigurationModule,
    LoggingModule,
    CoreModule,
  ],
  providerRegistrations: [],
  configurationDefinitions: [
    /**
     * Cloudflare account ID used to derive the default R2 endpoint when `r2.endpoint` is not set.
     * Optional at boot so multi-instance apps using `R2ConfigProviderInterface` or non-R2
     * Cloudflare features do not have to set global credentials.
     */
    {
      parameterName: CloudflareConfigurationKeys.AccountId,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_ACCOUNT_ID"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_ACCOUNT_ID"),
      ],
    },
    /**
     * Cloudflare R2 S3 API access key ID for the default R2 instance.
     */
    {
      parameterName: CloudflareConfigurationKeys.R2AccessKeyId,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_R2_ACCESS_KEY_ID"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_ACCESS_KEY_ID"),
      ],
    },
    /**
     * Cloudflare R2 S3 API secret access key for the default R2 instance.
     */
    {
      parameterName: CloudflareConfigurationKeys.R2SecretAccessKey,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
      ],
    },
    /**
     * Optional default R2 bucket name for the default instance.
     */
    {
      parameterName: CloudflareConfigurationKeys.R2DefaultBucket,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_R2_DEFAULT_BUCKET"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_DEFAULT_BUCKET"),
      ],
    },
    /**
     * Cloudflare R2 jurisdiction (`"default" | "eu" | "fedramp"`). Defaults to `"default"`.
     */
    {
      parameterName: CloudflareConfigurationKeys.R2Jurisdiction,
      isRequired: false,
      defaultValue: R2JurisdictionEnum.Default,
      defaultResolvers: [
        new EnumResolver(
          new EnvironmentVariableResolver("CLOUDFLARE_R2_JURISDICTION"),
          R2JurisdictionEnum,
        ),
        new EnumResolver(
          new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_JURISDICTION"),
          R2JurisdictionEnum,
        ),
      ],
    },
    /**
     * Optional custom S3-compatible endpoint override (e.g. local MinIO / SeaweedFS).
     */
    {
      parameterName: CloudflareConfigurationKeys.R2Endpoint,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_R2_ENDPOINT"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_ENDPOINT"),
      ],
    },
    /**
     * Optional public custom domain base URL (e.g. `https://cdn.example.com`) for public buckets.
     */
    {
      parameterName: CloudflareConfigurationKeys.R2PublicBaseUrl,
      isRequired: false,
      defaultValue: "",
      defaultResolvers: [
        new EnvironmentVariableResolver("CLOUDFLARE_R2_PUBLIC_BASE_URL"),
        new EnvironmentVariableResolver("PRISTINE_CLOUDFLARE_R2_PUBLIC_BASE_URL"),
      ],
    },
  ],
};
