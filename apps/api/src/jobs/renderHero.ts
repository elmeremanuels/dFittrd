/**
 * Hero render job: avatar render (never a raw photo) + merchant flat-lay → TryOnRouter →
 * PNG on the local volume (≤ 24 h) + ledger entry + usage event. Optional video of the still.
 */
import { eq } from 'drizzle-orm';
import { isTryOnError, motionPromptFromMetadata, promptFromMetadata, type GarmentInput, type PersonInput, type VideoOptions } from '@curtain/tryon-providers';
import type { App } from '../app.js';
import { renderJobs } from '../db/schema.js';
import { fetchPublicBytes, UnsafeUrlError, type LookupLike, type PinnedTransport } from '../lib/safeFetch.js';
import { writeLedger } from '../services/ledger.js';
import { asGarment, findProductById } from '../services/products.js';
import { recordUsage } from '../services/usage.js';

export interface RenderHeroJob {
  jobId: string;
}

const FLAT_LAY_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Fetches the merchant's flat-lay through the SSRF guard (public http(s) hosts only, DNS pinned,
 * redirects re-checked, 10 MB cap). A forbidden or unavailable URL yields `null`: the render proceeds from
 * metadata alone rather than failing the job.
 */
export async function fetchImage(transport: PinnedTransport, url: string, opts: { lookup?: LookupLike; timeoutMs?: number; onUnsafe?: (err: UnsafeUrlError) => void } = {}): Promise<Uint8Array | null> {
  try {
    return await fetchPublicBytes(transport, url, { lookup: opts.lookup, maxBytes: FLAT_LAY_MAX_BYTES, timeoutMs: opts.timeoutMs ?? 10_000, contentTypePrefix: 'image/' });
  } catch (err) {
    if (err instanceof UnsafeUrlError) opts.onUnsafe?.(err);
    return null;
  }
}

export function videoDuration(seconds: number): VideoOptions['durationSec'] {
  const allowed: VideoOptions['durationSec'][] = [4, 6, 8, 10, 12, 15];
  return allowed.reduce((best, d) => (Math.abs(d - seconds) < Math.abs(best - seconds) ? d : best), allowed[0]!);
}

export function makeRenderHeroHandler(app: App) {
  const { db, publicTransport, lookup, now } = app.ctx;
  return async ({ jobId }: RenderHeroJob): Promise<void> => {
    const job = await db.query.renderJobs.findFirst({ where: eq(renderJobs.id, jobId) });
    if (!job || job.status === 'done' || job.status === 'expired') return;
    // The device may have been erased since the job was read (D68): then nothing is rendered or paid for.
    const started = await db.update(renderJobs).set({ status: 'running', startedAt: now() }).where(eq(renderJobs.id, jobId)).returning({ id: renderJobs.id });
    if (started.length === 0) {
      await app.renders.remove(job.personPath);
      return;
    }
    const fail = async (error: string) => {
      await db.update(renderJobs).set({ status: 'failed', error: error.slice(0, 500), finishedAt: now() }).where(eq(renderJobs.id, jobId));
      await app.renders.remove(job.personPath);
      await db.update(renderJobs).set({ personPath: null }).where(eq(renderJobs.id, jobId));
    };
    try {
      const product = await findProductById(db, job.productId);
      const garment = product ? asGarment(product) : null;
      const personBytes = job.personPath ? await app.renders.read(job.personPath) : null;
      if (!product || !garment) return fail('product_unavailable');
      if (!personBytes) return fail('person_image_missing');

      const flatLay = garment.flatLayPhoto
        ? await fetchImage(publicTransport, garment.flatLayPhoto, {
            lookup,
            onUnsafe: (err) => app.log.warn({ jobId, shopId: job.shopId, reason: err.reason }, 'flat-lay URL rejected by the SSRF guard; rendering from metadata'),
          })
        : null;
      const garmentInput: GarmentInput = {
        id: product.externalId,
        category: garment.category,
        ...(flatLay ? { flatLayPhoto: flatLay } : {}),
        primaryColorHex: garment.primaryColorHex,
        fabric: {
          primary: garment.fabric.primary,
          ...(garment.fabric.weightGsm !== undefined ? { weightGsm: garment.fabric.weightGsm } : {}),
          stretchPct: garment.fabric.stretchPct,
          drape: garment.fabric.drape,
          ...(garment.fabric.opacity !== undefined ? { opacity: garment.fabric.opacity } : {}),
          ...(garment.fabric.sheen !== undefined ? { sheen: garment.fabric.sheen } : {}),
        },
        patternBlock: garment.patternBlock,
        size: job.size,
      };
      // The only PersonInput shape that exists: an avatar render under the heroOptIn tier.
      const person: PersonInput = { kind: 'avatarRender', image: personBytes, consentTier: 'heroOptIn' };
      const inputs = ['avatarRender', ...(flatLay ? ['flatLayPhoto'] : []), 'metadataPrompt'];

      const router = app.ctx.tryon();
      const { result, ledger } = await router.render(person, garmentInput, { quality: 'balanced', promptHint: promptFromMetadata(garmentInput) });
      const image = result.images[0];
      if (!image) return fail('provider_returned_no_image');
      const resultPath = await app.renders.write(jobId, 'image', image.png);

      let videoPath: string | null = null;
      let costUsd = ledger.costUsd;
      if (job.videoSeconds) {
        try {
          const v = await router.animate(image.png, garmentInput, { durationSec: videoDuration(job.videoSeconds), resolution: '720p', promptHint: motionPromptFromMetadata(garmentInput) });
          videoPath = await app.renders.write(jobId, 'video', v.result.mp4);
          costUsd += v.ledger.costUsd;
        } catch (err) {
          app.log.warn({ err, jobId }, 'hero video failed; still delivered without a clip');
        }
      }

      const finished = await db
        .update(renderJobs)
        .set({ status: 'done', provider: ledger.provider, model: ledger.model, costUsd, latencyMs: ledger.latencyMs, resultPath, videoPath, finishedAt: now(), personPath: null })
        .where(eq(renderJobs.id, jobId))
        .returning({ id: renderJobs.id });
      await app.renders.remove(job.personPath);
      if (finished.length === 0) {
        // The device was erased while the picture was being made (D68): no row points at these files any more.
        await app.renders.remove(resultPath);
        await app.renders.remove(videoPath);
        app.log.info({ jobId }, 'hero render finished after its device was erased; files removed');
        return;
      }

      const retentionHours = Math.min(job.retentionHours, ledger.retentionHours ?? job.retentionHours);
      await writeLedger(db, {
        deviceId: job.deviceId,
        shopId: job.shopId,
        productExternalId: product.externalId,
        kind: 'hero_render',
        inputs,
        payloadSummary: {
          bytes: personBytes.length,
          fields: ['person', 'productId', 'shopId', 'size', 'consent'],
          provider: ledger.provider,
          model: ledger.model,
          retentionHours,
          shopId: job.shopId,
        },
      });
      await recordUsage(db, { shopId: job.shopId, deviceId: job.deviceId, productId: product.id, kind: 'hero_render', costUsd, idempotencyKey: `render:${jobId}` });
    } catch (err) {
      const code = isTryOnError(err) ? err.code : 'internal';
      app.log.error({ err, jobId, code }, 'hero render failed');
      await fail(code);
    }
  };
}
