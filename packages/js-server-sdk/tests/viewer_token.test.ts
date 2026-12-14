import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signViewerToken } from '../src/viewer_token';
import type { RoomId, SigningKeyId } from '../src/types';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const signingKey = {
  id: 'f1d5c7a2-8e1b-4a8f-9a7c-2b3d4e5f6a7b' as SigningKeyId,
  privateKey: Buffer.from(privateKey).toString('base64'),
};
const roomId = 'stream-1' as RoomId;
const now = new Date('2026-12-07T12:00:00Z');
const nowSeconds = now.getTime() / 1000;

const decode = (segment: string) => JSON.parse(Buffer.from(segment, 'base64url').toString());

const decodeToken = (token: string) => {
  const [header, claims, signature] = token.split('.');
  return { header: decode(header), claims: decode(claims), signedPart: `${header}.${claims}`, signature };
};

describe('signViewerToken', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the signing key ID in the header', () => {
    const { header } = decodeToken(signViewerToken(signingKey, { roomId }));

    expect(header).toEqual({ alg: 'RS256', typ: 'fishjam-viewer+jwt', kid: signingKey.id });
  });

  it('signs with the private key, so the public key verifies the token', () => {
    const { signedPart, signature } = decodeToken(signViewerToken(signingKey, { roomId }));

    expect(verify('sha256', Buffer.from(signedPart), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('defaults to a random viewer ID and a 24 hour lifetime', () => {
    const { claims } = decodeToken(signViewerToken(signingKey, { roomId }));
    const { claims: otherClaims } = decodeToken(signViewerToken(signingKey, { roomId }));

    expect(claims).toEqual({
      aud: 'fishjam:viewer',
      sub: roomId,
      jti: expect.stringMatching(/^[0-9a-f-]{36}$/),
      iat: nowSeconds,
      exp: nowSeconds + 24 * 60 * 60,
    });
    expect(otherClaims.jti).not.toBe(claims.jti);
  });

  it('uses the given viewer ID and lifetime', () => {
    const { claims } = decodeToken(signViewerToken(signingKey, { roomId, viewerId: 'viewer-1', expiresIn: 60 }));

    expect(claims).toMatchObject({ jti: 'viewer-1', exp: nowSeconds + 60 });
  });

  it.each(['', 'a'.repeat(129), 'é'.repeat(65)])('rejects a viewer ID outside 1 to 128 bytes', (viewerId) => {
    expect(() => signViewerToken(signingKey, { roomId, viewerId })).toThrow(RangeError);
  });

  it('accepts a 128 byte viewer ID', () => {
    const { claims } = decodeToken(signViewerToken(signingKey, { roomId, viewerId: 'a'.repeat(128) }));

    expect(claims.jti).toBe('a'.repeat(128));
  });

  it.each([0, -60, 1.5, NaN])('rejects a lifetime that is not a positive whole number of seconds', (expiresIn) => {
    expect(() => signViewerToken(signingKey, { roomId, expiresIn })).toThrow(RangeError);
  });
});
