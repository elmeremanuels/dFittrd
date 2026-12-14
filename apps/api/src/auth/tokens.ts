/**
 * JWTs (jose, HS256 with JWT_SECRET):
 *  - device tokens: 30 days, `sub` = device id, `ver` = token_version (rotation invalidates old ones;
 *    an expired token can still rotate within DEVICE_TOKEN_ROTATE_GRACE_DAYS). D69: asked for with `remember: false`,
 *    24 hours (DEVICE_TOKEN_SHORT_TTL_HOURS), rotating within DEVICE_TOKEN_SHORT_GRACE_HOURS only;
 *  - try tokens: 10 minutes, `jti` stored in try_sessions, carries shop + product;
 *  - signed render URLs: HMAC, not JWT (short and cacheable).
 */
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { hmacHex, safeEqual, uuid } from '../lib/crypto.js';

export interface DeviceClaims {
  deviceId: string;
  tokenVersion: number;
  expiresAt: Date;
}

export interface TryClaims {
  jti: string;
  shopId: string;
  productId: string;
  expiresAt: Date;
}

export class TokenService {
  private readonly key: Uint8Array;
  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  /** The expiry for a device token issued at `issuedAt`; the routes store it before they sign (D68). */
  static deviceExpiry(ttlDays: number, issuedAt: Date = new Date()): Date {
    return new Date(issuedAt.getTime() + ttlDays * 86_400_000);
  }

  /** `expiresAt` defaults to now plus `ttlDays`; the JWT `exp` is that moment rounded down to the second. */
  async signDevice(deviceId: string, tokenVersion: number, ttlDays: number, expiresAt: Date = TokenService.deviceExpiry(ttlDays)): Promise<{ token: string; expiresAt: Date }> {
    const token = await new SignJWT({ ver: tokenVersion, typ: 'device' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(deviceId)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  /**
   * `graceSec` accepts a device token up to that long after `exp` (signature still checked). Only
   * POST /v1/devices/rotate passes it (carry-over #10): an expired token may be exchanged for a
   * fresh one, once, but never authenticates anything else.
   */
  async verifyDevice(token: string, opts: { graceSec?: number } = {}): Promise<DeviceClaims | null> {
    const p = await this.verify(token, opts.graceSec ?? 0);
    if (!p || p.typ !== 'device' || typeof p.sub !== 'string' || typeof p.ver !== 'number' || !p.exp) return null;
    return { deviceId: p.sub, tokenVersion: p.ver, expiresAt: new Date(p.exp * 1000) };
  }

  async signTry(shopId: string, productId: string, ttlSec: number): Promise<{ token: string; jti: string; expiresAt: Date }> {
    const jti = uuid();
    const expiresAt = new Date(Date.now() + ttlSec * 1000);
    const token = await new SignJWT({ typ: 'try', sid: shopId, pid: productId })
      .setProtectedHeader({ alg: 'HS256' })
      .setJti(jti)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, jti, expiresAt };
  }

  /**
   * `graceSec` accepts a token up to that long after `exp` (signature still checked). Used by
   * fit-shown: a shopper may spend longer than the 10-minute link TTL in the embed, and the
   * session is already bound to their device at that point.
   */
  async verifyTry(token: string, opts: { graceSec?: number } = {}): Promise<TryClaims | null> {
    const p = await this.verify(token, opts.graceSec ?? 0);
    if (!p || p.typ !== 'try' || typeof p.jti !== 'string' || typeof p.sid !== 'string' || typeof p.pid !== 'string' || !p.exp) return null;
    return { jti: p.jti, shopId: p.sid, productId: p.pid, expiresAt: new Date(p.exp * 1000) };
  }

  /** Signed render URL query: `exp` (unix seconds) + `sig`. */
  signRender(jobId: string, kind: 'image' | 'video', exp: number): string {
    return hmacHex(this.key, `render:${kind}:${jobId}:${exp}`).slice(0, 40);
  }

  verifyRender(jobId: string, kind: 'image' | 'video', exp: number, sig: string, now = Date.now()): boolean {
    if (!Number.isFinite(exp) || exp * 1000 < now) return false;
    return safeEqual(this.signRender(jobId, kind, exp), sig);
  }

  private async verify(token: string, clockToleranceSec = 0): Promise<JWTPayload | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'], clockTolerance: clockToleranceSec });
      return payload;
    } catch {
      return null;
    }
  }
}
