import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum([
    'development',
    'test',
    'production'
  ]).default('development'),

  HOST: z.literal('127.0.0.1')
    .default('127.0.0.1'),

  PORT: z.coerce.number()
    .int()
    .min(1)
    .max(65535)
    .default(3201),

  FIXTURE_REVISION: z.enum([
    'v1',
    'v2'
  ]).default('v1'),

  MAGMA_MODE: z.enum([
    'disabled',
    'fixture',
    'live'
  ]).default('disabled')
}).superRefine((env, ctx) => {
  if (
    env.NODE_ENV === 'production' &&
    env.MAGMA_MODE !== 'live'
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['MAGMA_MODE'],
      message: 'Production requires live mode'
    });
  }
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env
): AppConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    throw new Error('Invalid application configuration');
  }

  return result.data;
}
