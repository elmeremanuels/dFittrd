/**
 * The avatar's render service from env (D42). The key is read in env.ts only (AGENTS.md rule 2); `fake` is refused in
 * production by env.ts, so a fake picture never reaches a shopper.
 */
import { FakeAvatarProvider, FalAvatarProvider, type AvatarProvider } from '@curtain/tryon-providers';
import type { Env } from '../env.js';

export function avatarProviderFromEnv(env: Env): AvatarProvider {
  return env.AVATAR_PROVIDER === 'fal' ? new FalAvatarProvider({ apiKey: env.FAL_API_KEY ?? '' }) : new FakeAvatarProvider();
}
