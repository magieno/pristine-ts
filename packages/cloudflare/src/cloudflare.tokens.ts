/**
 * Default instance name used when no explicit `instanceName` is specified on `R2ClientInterface`.
 */
export const DEFAULT_R2_INSTANCE_NAME = "default";

/**
 * DI tag under which `R2ConfigProviderInterface` implementations register themselves.
 */
export const R2ConfigProviderToken = "R2ConfigProviderInterface";

/**
 * DI tag under which `R2ClientInterface` is registered.
 */
export const R2ClientToken = "R2ClientInterface";
