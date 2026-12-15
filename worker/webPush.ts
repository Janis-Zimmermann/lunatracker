import type { StoredPushSubscription, WorkerEnvironment } from './types'

const utf8 = new TextEncoder()

export async function encryptWebPushPayload(
  subscription: Pick<StoredPushSubscription, 'p256dh' | 'auth'>,
  payload: string,
): Promise<Uint8Array> {
  const receiverPublicKey = base64UrlDecode(subscription.p256dh)
  const authSecret = base64UrlDecode(subscription.auth)
  if (receiverPublicKey.length !== 65 || receiverPublicKey[0] !== 4) {
    throw new Error('Push subscription contains an invalid P-256 public key.')
  }

  const ephemeral = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const senderPublicKey = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey))
  const receiverKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(receiverPublicKey),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: receiverKey },
    ephemeral.privateKey,
    256,
  ))
  const keyInfo = concat(utf8.encode('WebPush: info\0'), receiverPublicKey, senderPublicKey)
  const inputKeyMaterial = await hkdfExpand(await hmac(authSecret, sharedSecret), keyInfo, 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const pseudoRandomKey = await hmac(salt, inputKeyMaterial)
  const contentEncryptionKey = await hkdfExpand(pseudoRandomKey, utf8.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdfExpand(pseudoRandomKey, utf8.encode('Content-Encoding: nonce\0'), 12)

  const plaintext = concat(utf8.encode(payload), Uint8Array.of(2))
  const aesKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(contentEncryptionKey),
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  )
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
    aesKey,
    toArrayBuffer(plaintext),
  ))

  const header = new Uint8Array(16 + 4 + 1 + senderPublicKey.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096, false)
  header[20] = senderPublicKey.length
  header.set(senderPublicKey, 21)
  return concat(header, ciphertext)
}

export async function sendWebPush(
  subscription: StoredPushSubscription,
  payload: string,
  env: Pick<WorkerEnvironment, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>,
): Promise<Response> {
  const endpointUrl = new URL(subscription.endpoint)
  if (endpointUrl.protocol !== 'https:') throw new Error('Push endpoint must use HTTPS.')
  const jwt = await createVapidJwt(endpointUrl.origin, env)
  const body = await encryptWebPushPayload(subscription, payload)

  return fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: toArrayBuffer(body),
  })
}

async function createVapidJwt(
  audience: string,
  env: Pick<WorkerEnvironment, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>,
): Promise<string> {
  const publicBytes = base64UrlDecode(env.VAPID_PUBLIC_KEY)
  if (publicBytes.length !== 65 || publicBytes[0] !== 4) throw new Error('VAPID public key is invalid.')
  if (!env.VAPID_SUBJECT || (!env.VAPID_SUBJECT.startsWith('mailto:') && !env.VAPID_SUBJECT.startsWith('https://'))) {
    throw new Error('VAPID_SUBJECT must be a mailto: or https: contact URI.')
  }

  const header = base64UrlEncode(utf8.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = base64UrlEncode(utf8.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: env.VAPID_SUBJECT,
  })))
  const signingInput = `${header}.${claims}`
  const privateKey = await crypto.subtle.importKey('jwk', {
    kty: 'EC',
    crv: 'P-256',
    x: base64UrlEncode(publicBytes.slice(1, 33)),
    y: base64UrlEncode(publicBytes.slice(33, 65)),
    d: env.VAPID_PRIVATE_KEY,
    ext: true,
    key_ops: ['sign'],
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    utf8.encode(signingInput),
  ))
  return `${signingInput}.${base64UrlEncode(signature)}`
}

async function hmac(keyBytes: Uint8Array, value: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, toArrayBuffer(value)))
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const blocks: Uint8Array[] = []
  let previous: Uint8Array<ArrayBufferLike> = new Uint8Array()
  let blockIndex = 1
  let outputLength = 0
  while (outputLength < length) {
    previous = await hmac(prk, concat(previous, info, Uint8Array.of(blockIndex)))
    blocks.push(previous)
    outputLength += previous.length
    blockIndex += 1
  }
  return concat(...blocks).slice(0, length)
}

function base64UrlDecode(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  const binary = atob(base64)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const length = arrays.reduce((total, array) => total + array.length, 0)
  const result = new Uint8Array(length)
  let offset = 0
  for (const array of arrays) {
    result.set(array, offset)
    offset += array.length
  }
  return result
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length)
  new Uint8Array(buffer).set(bytes)
  return buffer
}
