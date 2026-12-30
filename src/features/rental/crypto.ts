import * as Crypto from 'expo-crypto';
import { ed25519 } from '@noble/curves/ed25519.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { SignedPayloadBlob, SimulatorSessionRequestType } from './types';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

export function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64_ALPHABET[(b0 >> 2) & 0x3f];
    out += BASE64_ALPHABET[((b0 & 0x03) << 4) | ((b1 >> 4) & 0x0f)];
    out += hasB1 ? BASE64_ALPHABET[((b1 & 0x0f) << 2) | ((b2 >> 6) & 0x03)] : '=';
    out += hasB2 ? BASE64_ALPHABET[b2 & 0x3f] : '=';
  }
  return out;
}

export function decodeBase64(input: string): Uint8Array | null {
  const clean = input.trim();
  if (!clean || clean.length % 4 !== 0) return null;

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const outLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charCodeAt(i + 2);
    const c3 = clean.charCodeAt(i + 3);

    const v0 = c0 < 128 ? BASE64_LOOKUP[c0] : 255;
    const v1 = c1 < 128 ? BASE64_LOOKUP[c1] : 255;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? BASE64_LOOKUP[c2] : 255;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? BASE64_LOOKUP[c3] : 255;

    if (v0 === 255 || v1 === 255 || v2 === 255 || v3 === 255) {
      return null;
    }

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outIdx < outLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triple & 0xff;
  }

  return out;
}

export function utf8ToBytes(value: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value);
  }
  const encoded = unescape(encodeURIComponent(value));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

export function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(binary));
}

/**
 * Rent API 1.3 · 단말 서명 검증 (Ed25519)
 * signedPayload 원문 바이트를 재직렬화하지 않고 그대로 검증한다.
 */
export function verifyEd25519SignedBlob(
  blob: SignedPayloadBlob,
  devicePublicKeysBase64: readonly string[],
): boolean {
  const payloadBytes = decodeBase64(blob.signedPayload);
  const sigBytes = decodeBase64(blob.signature);
  if (!payloadBytes || !sigBytes || sigBytes.length !== 64) {
    return false;
  }

  for (const keyB64 of devicePublicKeysBase64) {
    const pubBytes = decodeBase64(keyB64);
    if (!pubBytes || pubBytes.length !== 32) continue;
    try {
      if (ed25519.verify(sigBytes, payloadBytes, pubBytes)) {
        return true;
      }
    } catch {
      // Try remaining public keys (e.g. during key rotation).
    }
  }
  return false;
}

export function parseSignedJsonPayload<T>(signedPayloadBase64: string): T | null {
  const bytes = decodeBase64(signedPayloadBase64);
  if (!bytes) return null;
  try {
    const parsed: unknown = JSON.parse(bytesToUtf8(bytes));
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/**
 * Simulator API-SIM-15 (D-SIM-27) · 세션 키 요청 증명 `proof` 생성
 * M = UTF8("MODUTA-SESSION-V1" + LF + requestType + LF + rentalId + LF) || N (16B)
 * tag = HMAC-SHA-256(K, M) (32B)
 * proof = Base64(N || tag) (48B -> 64자)
 */
export function createSessionRequestProof(params: {
  sessionKeyBase64: string;
  requestType: SimulatorSessionRequestType;
  rentalId: string;
  nonceBytes?: Uint8Array;
}): { proof: string; nonceBytes: Uint8Array } | null {
  const keyBytes = decodeBase64(params.sessionKeyBase64);
  if (!keyBytes || keyBytes.length !== 32) {
    return null;
  }

  const nonce =
    params.nonceBytes && params.nonceBytes.length === 16
      ? params.nonceBytes
      : Crypto.getRandomBytes(16);

  const prefix = utf8ToBytes(`MODUTA-SESSION-V1\n${params.requestType}\n${params.rentalId}\n`);
  const message = new Uint8Array(prefix.length + nonce.length);
  message.set(prefix, 0);
  message.set(nonce, prefix.length);

  const tag = hmac(sha256, keyBytes, message);
  const combined = new Uint8Array(nonce.length + tag.length);
  combined.set(nonce, 0);
  combined.set(tag, nonce.length);

  return {
    proof: encodeBase64(combined),
    nonceBytes: nonce,
  };
}
