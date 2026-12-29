/**
 * Default instance name used when no explicit `instanceName` is specified on `R2ClientInterface`.
 */
export const DEFAULT_R2_INSTANCE_NAME = "default";

/**
 * DI token under which static `R2Config` objects can be registered via `providerRegistrations`
 * (mirroring `@pristine-ts/mysql`'s config registration pattern).
 */
export const R2ConfigToken = "R2Config";

/**
 * DI tag under which `R2ConfigProviderInterface` implementations register themselves.
 */
export const R2ConfigProviderToken = "R2ConfigProviderInterface";

/**
 * DI tag under which `R2ClientInterface` is registered.
 */
export const R2ClientToken = "R2ClientInterface";
