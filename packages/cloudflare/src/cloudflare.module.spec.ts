import "reflect-metadata";
import {AppModuleInterface, tag} from "@pristine-ts/common";
import {Kernel} from "@pristine-ts/core";
import {injectable} from "tsyringe";
import {CloudflareConfigurationKeys} from "./cloudflare.configuration-keys";
import {CloudflareModule} from "./cloudflare.module";
import {CloudflareModuleKeyname} from "./cloudflare.module.keyname";
import {R2ClientToken, R2ConfigProviderToken, R2ConfigToken} from "./cloudflare.tokens";
import {R2Config} from "./configs/r2.config";
import {R2ClientInterface} from "./interfaces/r2-client.interface";
import {R2ConfigProviderInterface} from "./interfaces/r2-config-provider.interface";

describe("CloudflareModule", () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    "CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_R2_ACCESS_KEY_ID",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "CLOUDFLARE_R2_DEFAULT_BUCKET",
    "CLOUDFLARE_R2_JURISDICTION",
    "CLOUDFLARE_R2_ENDPOINT",
    "CLOUDFLARE_R2_PUBLIC_BASE_URL",
    "PRISTINE_CLOUDFLARE_ACCOUNT_ID",
    "PRISTINE_CLOUDFLARE_R2_ACCESS_KEY_ID",
    "PRISTINE_CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "PRISTINE_CLOUDFLARE_R2_DEFAULT_BUCKET",
    "PRISTINE_CLOUDFLARE_R2_JURISDICTION",
    "PRISTINE_CLOUDFLARE_R2_ENDPOINT",
    "PRISTINE_CLOUDFLARE_R2_PUBLIC_BASE_URL",
  ];

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it("should export CloudflareModuleKeyname as 'pristine.cloudflare'", () => {
    expect(CloudflareModuleKeyname).toBe("pristine.cloudflare");
    expect(CloudflareModule.keyname).toBe("pristine.cloudflare");
  });

  it("should boot Kernel with default single-instance module configuration and resolve R2ClientInterface", async () => {
    const appModule: AppModuleInterface = {
      keyname: "test.cloudflare.single",
      importModules: [CloudflareModule],
      importServices: [],
      providerRegistrations: [],
    };

    const kernel = new Kernel();
    await kernel.start(appModule, {
      [CloudflareConfigurationKeys.AccountId]: "acct-single",
      [CloudflareConfigurationKeys.R2AccessKeyId]: "ak-single",
      [CloudflareConfigurationKeys.R2SecretAccessKey]: "sk-single",
      [CloudflareConfigurationKeys.R2DefaultBucket]: "single-bucket",
      [CloudflareConfigurationKeys.R2Jurisdiction]: "eu",
      [CloudflareConfigurationKeys.R2PublicBaseUrl]: "https://cdn.single.test/",
    });

    const r2 = kernel.container.resolve<R2ClientInterface>(R2ClientToken);
    expect(r2.getDefaultBucket()).toBe("single-bucket");
    expect(r2.getPublicUrl("/downloads/file.zip")).toBe("https://cdn.single.test/downloads/file.zip");

    const sdk = r2.getClient();
    expect(await sdk.config.region()).toBe("auto");
    expect(await sdk.config.endpoint!()).toMatchObject({
      hostname: "acct-single.eu.r2.cloudflarestorage.com",
    });
  });

  it("should resolve default configuration from CLOUDFLARE_* environment variables", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct-env";
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "ak-env";
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "sk-env";
    process.env.CLOUDFLARE_R2_JURISDICTION = "fedramp";
    process.env.CLOUDFLARE_R2_DEFAULT_BUCKET = "env-bucket";

    const appModule: AppModuleInterface = {
      keyname: "test.cloudflare.env",
      importModules: [CloudflareModule],
      importServices: [],
      providerRegistrations: [],
    };

    const kernel = new Kernel();
    await kernel.start(appModule);

    const r2 = kernel.container.resolve<R2ClientInterface>(R2ClientToken);
    expect(r2.getDefaultBucket()).toBe("env-bucket");
    expect(await r2.getClient().config.endpoint!()).toMatchObject({
      hostname: "acct-env.fedramp.r2.cloudflarestorage.com",
    });
  });

  it("should boot without global credentials and support multi-instance R2ConfigToken registrations", async () => {
    const artifactsConfig: R2Config = {
      instanceName: "artifacts",
      accountId: "acct-art",
      accessKeyId: "ak-art",
      secretAccessKey: "sk-art",
      defaultBucket: "app-artifacts",
      publicBaseUrl: "https://cdn.example.com",
    };
    const backupsConfig: R2Config = {
      instanceName: "backups",
      endpoint: "http://127.0.0.1:9000",
      accessKeyId: "minio",
      secretAccessKey: "miniosecret",
      defaultBucket: "db-backups",
      forcePathStyle: true,
    };

    const appModule: AppModuleInterface = {
      keyname: "test.cloudflare.multi",
      importModules: [CloudflareModule],
      importServices: [],
      providerRegistrations: [
        {token: R2ConfigToken, useValue: artifactsConfig},
        {token: R2ConfigToken, useValue: backupsConfig},
      ],
    };

    const kernel = new Kernel();
    await kernel.start(appModule);

    const r2 = kernel.container.resolve<R2ClientInterface>(R2ClientToken);
    const artifacts = r2.forInstance("artifacts");
    const backups = r2.forInstance("backups");

    expect(artifacts.getDefaultBucket()).toBe("app-artifacts");
    expect(artifacts.getPublicUrl("v1/app.dmg")).toBe("https://cdn.example.com/v1/app.dmg");
    expect(await artifacts.getClient().config.endpoint!()).toMatchObject({
      hostname: "acct-art.r2.cloudflarestorage.com",
    });

    expect(backups.getDefaultBucket()).toBe("db-backups");
    expect(await backups.getClient().config.endpoint!()).toMatchObject({
      protocol: "http:",
      hostname: "127.0.0.1",
      port: 9000,
    });
  });

  it("should support custom @tag('R2ConfigProviderInterface') providers registered in the container", async () => {
    @tag(R2ConfigProviderToken)
    @injectable()
    class DynamicTestR2ConfigProvider implements R2ConfigProviderInterface {
      public supports(instanceName: string): boolean {
        return instanceName === "dynamic-tenant";
      }

      public getR2Config(instanceName: string): R2Config {
        return {
          instanceName,
          accountId: "acct-dynamic",
          accessKeyId: "ak-dyn",
          secretAccessKey: "sk-dyn",
          jurisdiction: "eu",
          publicBaseUrl: "https://tenant.example.com",
        };
      }
    }

    const appModule: AppModuleInterface = {
      keyname: "test.cloudflare.custom-provider",
      importModules: [CloudflareModule],
      importServices: [],
      providerRegistrations: [],
    };

    const kernel = new Kernel();
    await kernel.start(appModule);

    const r2 = kernel.container.resolve<R2ClientInterface>(R2ClientToken);
    const tenant = r2.forInstance("dynamic-tenant");

    expect(tenant.getPublicUrl("logo.svg")).toBe("https://tenant.example.com/logo.svg");
    expect(await tenant.getClient().config.endpoint!()).toMatchObject({
      hostname: "acct-dynamic.eu.r2.cloudflarestorage.com",
    });
  });
});
