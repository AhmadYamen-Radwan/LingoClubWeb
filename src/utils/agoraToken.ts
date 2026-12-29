export const AGORA_PRIVILEGE_JOIN_CHANNEL = 1;
export const AGORA_PRIVILEGE_PUBLISH_AUDIO = 2;

export function sanitizeAgoraChannelName(chamberId: string, sessionId: string): string {
  const raw = `lc-${chamberId}-${sessionId}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  return raw.slice(0, 64).replace(/[-_]+$/, '') || 'lc-chamber';
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Unsigned(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

class LeWriter {
  private chunks: Uint8Array[] = [];
  private totalLen = 0;

  putUint16(value: number): this {
    const buf = new Uint8Array(2);
    new DataView(buf.buffer).setUint16(0, value & 0xffff, true);
    this.chunks.push(buf);
    this.totalLen += 2;
    return this;
  }

  putUint32(value: number): this {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, value >>> 0, true);
    this.chunks.push(buf);
    this.totalLen += 4;
    return this;
  }

  putBytes(bytes: Uint8Array): this {
    this.putUint16(bytes.byteLength);
    this.chunks.push(bytes);
    this.totalLen += bytes.byteLength;
    return this;
  }

  concat(): Uint8Array {
    const out = new Uint8Array(this.totalLen);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const a of arrays) total += a.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

async function hmacSha256(keyBytes: Uint8Array, dataBytes: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength) as ArrayBuffer,
  );
  return new Uint8Array(sig);
}

export interface BuildAgoraTokenParams {
  appId: string;
  appCertificate: string;
  channelName: string;
  uid: string;
  expireSeconds?: number;
  salt?: number;
  nowSec?: number;
}

/**
 * Generates an Agora RTC AccessToken v006 bound to a string userAccount (Firebase UID)
 * using Web Crypto HMAC-SHA256 so it runs identically on Cloudflare Workers and Node.js.
 * Returns null if appCertificate is empty (Agora Testing mode / App ID only).
 */
export async function buildAgoraRtcToken006(
  params: BuildAgoraTokenParams,
): Promise<string | null> {
  const appId = params.appId.trim();
  const appCertificate = params.appCertificate.trim();
  if (!appId || !appCertificate) return null;

  const encoder = new TextEncoder();
  const channelBytes = encoder.encode(params.channelName);
  const uidBytes = encoder.encode(params.uid);
  const appIdBytes = encoder.encode(appId);
  const certBytes = encoder.encode(appCertificate);

  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const ttl = Math.max(60, Math.min(86_400, params.expireSeconds ?? 7_200));
  const privilegeExpiredTs = nowSec + ttl;
  const ts = nowSec + 86_400;

  let salt = params.salt;
  if (typeof salt !== 'number') {
    const rand = new Uint32Array(1);
    crypto.getRandomValues(rand);
    salt = rand[0] >>> 0;
  }

  // Audio-only privileges sorted ascending by key per Agora v006 spec
  const privileges: Array<[number, number]> = [
    [AGORA_PRIVILEGE_JOIN_CHANNEL, privilegeExpiredTs],
    [AGORA_PRIVILEGE_PUBLISH_AUDIO, privilegeExpiredTs],
  ];

  const msgWriter = new LeWriter();
  msgWriter.putUint32(salt).putUint32(ts).putUint16(privileges.length);
  for (const [k, v] of privileges) {
    msgWriter.putUint16(k).putUint32(v);
  }
  const rawMessage = msgWriter.concat();

  const toSign = concatBytes(appIdBytes, channelBytes, uidBytes, rawMessage);
  const signature = await hmacSha256(certBytes, toSign);

  const crcChannel = crc32Unsigned(channelBytes);
  const crcUid = crc32Unsigned(uidBytes);

  const contentWriter = new LeWriter();
  contentWriter
    .putBytes(signature)
    .putUint32(crcChannel)
    .putUint32(crcUid)
    .putBytes(rawMessage);

  return `006${appId}${bytesToBase64(contentWriter.concat())}`;
}

export function decodeAgoraToken006(token: string): {
  version: string;
  appId: string;
  signature: Uint8Array;
  crcChannel: number;
  crcUid: number;
  salt: number;
  ts: number;
  privileges: Record<number, number>;
  rawMessage: Uint8Array;
} {
  const version = token.slice(0, 3);
  const appId = token.slice(3, 35);
  const content = base64ToBytes(token.slice(35));
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  let offset = 0;

  const sigLen = view.getUint16(offset, true);
  offset += 2;
  const signature = content.slice(offset, offset + sigLen);
  offset += sigLen;

  const crcChannel = view.getUint32(offset, true);
  offset += 4;
  const crcUid = view.getUint32(offset, true);
  offset += 4;

  const msgLen = view.getUint16(offset, true);
  offset += 2;
  const rawMessage = content.slice(offset, offset + msgLen);

  const msgView = new DataView(rawMessage.buffer, rawMessage.byteOffset, rawMessage.byteLength);
  let mOff = 0;
  const salt = msgView.getUint32(mOff, true);
  mOff += 4;
  const ts = msgView.getUint32(mOff, true);
  mOff += 4;
  const mapLen = msgView.getUint16(mOff, true);
  mOff += 2;

  const privileges: Record<number, number> = {};
  for (let i = 0; i < mapLen; i += 1) {
    const k = msgView.getUint16(mOff, true);
    mOff += 2;
    const v = msgView.getUint32(mOff, true);
    mOff += 4;
    privileges[k] = v;
  }

  return { version, appId, signature, crcChannel, crcUid, salt, ts, privileges, rawMessage };
}
