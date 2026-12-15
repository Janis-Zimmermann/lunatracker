import { describe, expect, it } from 'vitest'
import { encryptWebPushPayload } from './webPush'

const encoder = new TextEncoder()

describe('encryptWebPushPayload', () => {
  it('creates an aes128gcm record decryptable by the browser subscription key', async () => {
    const receiver = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )
    const receiverPublic = new Uint8Array(await crypto.subtle.exportKey('raw', receiver.publicKey))
    const auth = crypto.getRandomValues(new Uint8Array(16))
    const body = await encryptWebPushPayload({
      p256dh: encodeBase64Url(receiverPublic),
      auth: encodeBase64Url(auth),
    }, '{"title":"Test"}')

    const salt = body.slice(0, 16)
    const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16, false)
    const keyLength = body[20]
    const senderPublic = body.slice(21, 21 + keyLength)
    expect(recordSize).toBe(4096)
    expect(keyLength).toBe(65)

    const senderKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(senderPublic),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    )
    const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'ECDH', public: senderKey },
      receiver.privateKey,
      256,
    ))
    const keyInfo = concat(encoder.encode('WebPush: info\0'), receiverPublic, senderPublic)
    const inputKeyMaterial = await hkdfExpand(await hmac(auth, sharedSecret), keyInfo, 32)
    const pseudoRandomKey = await hmac(salt, inputKeyMaterial)
    const contentKey = await hkdfExpand(pseudoRandomKey, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
    const nonce = await hkdfExpand(pseudoRandomKey, encoder.encode('Content-Encoding: nonce\0'), 12)
    const aesKey = await crypto.subtle.importKey('raw', toArrayBuffer(contentKey), 'AES-GCM', false, ['decrypt'])
    const headerLength = 21 + keyLength
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(body.slice(headerLength)),
    )
    const decoded = new Uint8Array(plaintext)

    expect(new TextDecoder().decode(decoded.slice(0, -1))).toBe('{"title":"Test"}')
    expect(decoded[decoded.length - 1]).toBe(2)
  })
})

async function hmac(keyBytes: Uint8Array, value: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', toArrayBuffer(keyBytes), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, toArrayBuffer(value)))
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const blocks: Uint8Array[] = []
  let previous: Uint8Array<ArrayBufferLike> = new Uint8Array()
  let outputLength = 0
  for (let index = 1; outputLength < length; index += 1) {
    previous = await hmac(prk, concat(previous, info, Uint8Array.of(index)))
    blocks.push(previous)
    outputLength += previous.length
  }
  return concat(...blocks).slice(0, length)
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(arrays.reduce((length, array) => length + array.length, 0))
  let offset = 0
  arrays.forEach((array) => { result.set(array, offset); offset += array.length })
  return result
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length)
  new Uint8Array(buffer).set(bytes)
  return buffer
}
