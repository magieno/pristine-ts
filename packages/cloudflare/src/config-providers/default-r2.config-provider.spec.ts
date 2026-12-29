import "reflect-metadata";
import {DEFAULT_R2_INSTANCE_NAME} from "../cloudflare.tokens";
import {R2Config} from "../configs/r2.config";
import {R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {DefaultR2ConfigProvider} from "./default-r2.config-provider";

describe("DefaultR2ConfigProvider", () => {
  it("should resolve the default instance from module-level configuration parameters", () => {
    const provider = new DefaultR2ConfigProvider(
      "acct-123",
      "ak-default",
      "sk-default",
      "my-bucket",
      R2JurisdictionEnum.Eu,
      "",
      "https://cdn.example.com",
      [],
    );

    expect(provider.supports(DEFAULT_R2_INSTANCE_NAME)).toBe(true);
    expect(provider.supports("artifacts")).toBe(false);

    expect(provider.getR2Config(DEFAULT_R2_INSTANCE_NAME)).toEqual({
      instanceName: DEFAULT_R2_INSTANCE_NAME,
      accountId: "acct-123",
      accessKeyId: "ak-default",
      secretAccessKey: "sk-default",
      defaultBucket: "my-bucket",
      jurisdiction: "eu",
      endpoint: undefined,
      publicBaseUrl: "https://cdn.example.com",
    });
  });

  it("should not report support for 'default' when neither module config nor static R2Config is set", () => {
    const provider = new DefaultR2ConfigProvider();

    expect(provider.supports(DEFAULT_R2_INSTANCE_NAME)).toBe(false);
    expect(() => provider.getR2Config(DEFAULT_R2_INSTANCE_NAME)).toThrow(CloudflareR2ConfigError);
  });

  it("should resolve named instances from registered R2Config entries and prefer later overrides", () => {
    const configs: R2Config[] = [
      {
        instanceName: "artifacts",
        accountId: "acct-old",
        accessKeyId: "ak-old",
        secretAccessKey: "sk-old",
      },
      {
        instanceName: "artifacts",
        accountId: "acct-new",
        accessKeyId: "ak-new",
        secretAccessKey: "sk-new",
        publicBaseUrl: "https://downloads.example.com",
      },
      {
        instanceName: "backups",
        accountId: "acct-eu",
        accessKeyId: "ak-eu",
        secretAccessKey: "sk-eu",
        jurisdiction: "eu",
      },
    ];

    const provider = new DefaultR2ConfigProvider("", "", "", "", R2JurisdictionEnum.Default, "", "", configs);

    expect(provider.supports("artifacts")).toBe(true);
    expect(provider.supports("backups")).toBe(true);
    expect(provider.supports("unknown")).toBe(false);

    expect(provider.getR2Config("artifacts").accountId).toBe("acct-new");
    expect(provider.getR2Config("backups").jurisdiction).toBe("eu");

    try {
      provider.getR2Config("unknown");
      fail("Expected CloudflareR2ConfigError to be thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(CloudflareR2ConfigError);
      expect((error as CloudflareR2ConfigError).options.code).toBe(CloudflareErrorCode.R2InstanceNotFound);
    }
  });
});
