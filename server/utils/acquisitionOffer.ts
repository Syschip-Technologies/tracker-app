import type { H3Event } from 'h3';
import { recordAcquisitionOffer } from '~~/server/db/repositories/billing';
import { getVerifiedAccountCreatedAt } from './auth';

export async function armAcquisitionOffer(event: H3Event, userId: string) {
  const createdAt = await getVerifiedAccountCreatedAt(event, userId);
  if (!createdAt) return;
  await recordAcquisitionOffer(userId, createdAt);
}
