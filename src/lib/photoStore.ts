/**
 * Where picked photos' copies are kept: private Vercel Blob storage, one folder per household
 * (`households/<id>/`). Each copy is encrypted with ENCRYPTION_KEY before it's uploaded, so the Blob
 * store holds only ciphertext; tablets get the photo through `/api/photos/<id>`, decrypted by the
 * server. Tests use the in-memory store.
 */
import { randomUUID } from 'node:crypto'
import { decryptBytes, encryptBytes } from './crypto'

export interface StoredFile {
  body: ReadableStream<Uint8Array>
  contentType: string
}

export interface PhotoStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  /** Null when there's no such file. */
  get(key: string): Promise<StoredFile | null>
  delete(keys: string[]): Promise<void>
}

/** A new, unguessable key in the household's folder. */
export function newPhotoKey(householdId: string): string {
  return `households/${householdId}/${randomUUID()}`
}

/** Where a photo's settings-page thumbnail is kept, beside its copy (photos copied before thumbnails have none). */
export function thumbKey(storageKey: string): string {
  return `${storageKey}.thumb`
}

/** A photo's copy and its thumbnail, for deleting both. */
export function photoKeys(storageKeys: string[]): string[] {
  return storageKeys.flatMap((key) => [key, thumbKey(key)])
}

/** Vercel Blob needs its read-write token (set by Vercel when a Blob store is connected to the project). */
export function photoStoreConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.BLOB_READ_WRITE_TOKEN?.trim())
}

export const PHOTO_STORE_PROBLEM =
  'BLOB_READ_WRITE_TOKEN is not set. Create a private Blob store in the Vercel project and add its token.'

/** The household's photo store: private Vercel Blob storage, with every copy encrypted. */
export function blobStore(env: NodeJS.ProcessEnv = process.env): PhotoStore {
  return encryptedStore(rawBlobStore(env), env)
}

/** Stored ahead of the photo inside the encryption: the content type's length (1 byte), then the type. */
function withContentType(bytes: Uint8Array, contentType: string): Buffer {
  const type = Buffer.from(contentType, 'utf8')
  if (type.length > 255) throw new Error('Content type too long')
  return Buffer.concat([Buffer.from([type.length]), type, bytes])
}

/**
 * Encrypts each file before `inner` stores it, and decrypts it on the way back. The file's key is
 * bound to its encryption, so a copy moved to another key (another household's folder) won't open.
 * What `inner` sees is opaque: `application/octet-stream`, with the real type inside the encryption.
 */
export function encryptedStore(inner: PhotoStore, env: NodeJS.ProcessEnv = process.env): PhotoStore {
  return {
    async put(key, bytes, contentType) {
      await inner.put(key, encryptBytes(withContentType(bytes, contentType), key, env), 'application/octet-stream')
    },
    async get(key) {
      const file = await inner.get(key)
      if (!file) return null
      const plain = decryptBytes(new Uint8Array(await new Response(file.body).arrayBuffer()), key, env)
      const typeLength = plain[0]
      return {
        body: new Blob([new Uint8Array(plain.subarray(1 + typeLength))]).stream(),
        contentType: plain.subarray(1, 1 + typeLength).toString('utf8'),
      }
    },
    delete: (keys) => inner.delete(keys),
  }
}

/** Private Vercel Blob storage, as is. The SDK is loaded on first use. */
function rawBlobStore(env: NodeJS.ProcessEnv): PhotoStore {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim()
  const sdk = () => import('@vercel/blob')
  return {
    async put(key, bytes, contentType) {
      const { put } = await sdk()
      await put(key, Buffer.from(bytes), { access: 'private', contentType, addRandomSuffix: false, token })
    },
    async get(key) {
      const { get } = await sdk()
      const result = await get(key, { access: 'private', token })
      if (!result || result.statusCode !== 200) return null
      return { body: result.stream, contentType: result.blob.contentType }
    },
    async delete(keys) {
      if (keys.length === 0) return
      const { del } = await sdk()
      await del(keys, { token })
    },
  }
}

/** For tests. */
export function memoryStore(): PhotoStore & { files: Map<string, { bytes: Uint8Array; contentType: string }> } {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>()
  return {
    files,
    async put(key, bytes, contentType) {
      files.set(key, { bytes, contentType })
    },
    async get(key) {
      const file = files.get(key)
      return file ? { body: new Blob([new Uint8Array(file.bytes)]).stream(), contentType: file.contentType } : null
    },
    async delete(keys) {
      for (const key of keys) files.delete(key)
    },
  }
}
