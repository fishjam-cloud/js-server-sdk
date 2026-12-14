import { randomUUID, sign } from 'node:crypto';

import type { ViewerTokenOptions, ViewerTokenSigningKey } from './types';

const DAY_IN_SECONDS = 24 * 60 * 60;
const MAX_VIEWER_ID_BYTES = 128;

const toBase64Url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * Sign a livestream viewer token locally, without a request to Fishjam, with a signing key created by
 * {@link FishjamClient.createSigningKey}. The token lets one viewer watch a private livestream of the
 * key's owner. It can't be revoked: it stays valid until it expires, even if the viewer is deleted.
 *
 * @throws RangeError when the viewer ID isn't from 1 to 128 bytes long, or the lifetime isn't a positive whole
 * number of seconds.
 *
 * @example
 * ```ts
 * import { signViewerToken, type RoomId, type SigningKeyId } from '@fishjam-cloud/js-server-sdk';
 *
 * declare const roomId: RoomId;
 * // ---cut---
 * const token = signViewerToken(
 *   { id: process.env.FISHJAM_SIGNING_KEY_ID as SigningKeyId, privateKey: process.env.FISHJAM_SIGNING_KEY_PRIVATE_KEY! },
 *   { roomId, expiresIn: 60 * 60 },
 * );
 * ```
 * @category Client
 */
export const signViewerToken = (
  signingKey: ViewerTokenSigningKey,
  { roomId, viewerId = randomUUID(), expiresIn = DAY_IN_SECONDS }: ViewerTokenOptions
): string => {
  const viewerIdBytes = Buffer.byteLength(viewerId);
  if (viewerIdBytes < 1 || viewerIdBytes > MAX_VIEWER_ID_BYTES) {
    throw new RangeError('The viewer ID must be from 1 to 128 bytes long');
  }
  if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
    throw new RangeError('The token lifetime must be a positive whole number of seconds');
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: 'RS256', typ: 'fishjam-viewer+jwt', kid: signingKey.id });
  const claims = toBase64Url({
    aud: 'fishjam:viewer',
    sub: roomId,
    jti: viewerId,
    iat: issuedAt,
    exp: issuedAt + expiresIn,
  });
  const privateKey = Buffer.from(signingKey.privateKey, 'base64').toString();
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), privateKey).toString('base64url');
  return `${header}.${claims}.${signature}`;
};
