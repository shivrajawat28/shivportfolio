import crypto from 'crypto';
import path from 'path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { eq } from 'drizzle-orm';
import { sanitizeDbError, type AppDatabase } from '../db/index.ts';
import * as schema from '../db/schema.ts';

export type StorageDriver = 's3' | 'supabase' | 'db';
export type BucketType = 'public' | 'private';

export interface StoredFileMetadata {
  storageKey: string;
  storageProvider: StorageDriver;
  publicUrl: string | null;
}

export function getActiveStorageDriver(): StorageDriver {
  const configured = (process.env.STORAGE_PROVIDER || '').trim().toLowerCase();
  if (
    configured === 's3' &&
    process.env.S3_BUCKET &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY
  ) {
    return 's3';
  }
  if (
    configured === 'supabase' &&
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return 'supabase';
  }
  return 'db';
}

function getS3Client(): S3Client {
  return new S3Client({
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || undefined,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    },
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  });
}

function buildStorageKey(bucketType: BucketType, originalFilename: string): string {
  const ext = path.extname(originalFilename || '').toLowerCase() || '';
  const safeBase = path
    .basename(originalFilename || 'file', ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 40);
  const unique = crypto.randomUUID();
  return `${bucketType}/${Date.now()}-${unique}-${safeBase}${ext}`;
}

export async function uploadObject(params: {
  db: AppDatabase;
  buffer: Buffer;
  mimeType: string;
  originalFilename: string;
  bucketType: BucketType;
}): Promise<StoredFileMetadata> {
  const driver = getActiveStorageDriver();
  const storageKey = buildStorageKey(params.bucketType, params.originalFilename);

  if (driver === 's3') {
    const client = getS3Client();
    const bucket = process.env.S3_BUCKET as string;
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: storageKey,
        Body: params.buffer,
        ContentType: params.mimeType,
        ACL: params.bucketType === 'public' ? 'public-read' : 'private',
      })
    );

    const publicUrl =
      params.bucketType === 'public'
        ? process.env.S3_PUBLIC_BASE_URL
          ? `${process.env.S3_PUBLIC_BASE_URL.replace(/\/+$/, '')}/${storageKey}`
          : `/api/assets/public/${encodeURIComponent(storageKey)}`
        : null;

    return { storageKey, storageProvider: 's3', publicUrl };
  }

  if (driver === 'supabase') {
    const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    const bucket =
      params.bucketType === 'public'
        ? process.env.SUPABASE_PUBLIC_BUCKET || 'portfolio-public'
        : process.env.SUPABASE_PRIVATE_BUCKET || 'portfolio-private';

    const uploadRes = await fetch(
      `${baseUrl}/storage/v1/object/${bucket}/${storageKey}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': params.mimeType,
          'x-upsert': 'true',
        },
        body: new Uint8Array(params.buffer),
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Supabase storage upload failed: ${errText}`);
    }

    const publicUrl =
      params.bucketType === 'public'
        ? `${baseUrl}/storage/v1/object/public/${bucket}/${storageKey}`
        : null;

    return { storageKey, storageProvider: 'supabase', publicUrl };
  }

  // Persistent Cloud SQL PostgreSQL bytea object store
  try {
    await params.db.insert(schema.storedObjects).values({
      storageKey,
      bucketType: params.bucketType,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      originalFilename: params.originalFilename,
      data: params.buffer,
      createdAt: Date.now(),
    });
  } catch (error) {
    throw sanitizeDbError(error, 'uploadObject');
  }

  const publicUrl =
    params.bucketType === 'public'
      ? `/api/assets/public/${encodeURIComponent(storageKey)}`
      : null;

  return { storageKey, storageProvider: 'db', publicUrl };
}

export async function readObjectBuffer(params: {
  db: AppDatabase;
  storageKey: string;
  storageProvider: string;
  bucketType: BucketType;
}): Promise<{ buffer: Buffer; mimeType: string; originalFilename: string } | null> {
  if (params.storageProvider === 's3') {
    const client = getS3Client();
    const bucket = process.env.S3_BUCKET as string;
    try {
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: params.storageKey })
      );
      if (!result.Body) return null;
      const bytes = await result.Body.transformToByteArray();
      return {
        buffer: Buffer.from(bytes),
        mimeType: result.ContentType || 'application/octet-stream',
        originalFilename: path.basename(params.storageKey),
      };
    } catch {
      return null;
    }
  }

  if (params.storageProvider === 'supabase') {
    const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    const bucket =
      params.bucketType === 'public'
        ? process.env.SUPABASE_PUBLIC_BUCKET || 'portfolio-public'
        : process.env.SUPABASE_PRIVATE_BUCKET || 'portfolio-private';

    const res = await fetch(
      `${baseUrl}/storage/v1/object/authenticated/${bucket}/${params.storageKey}`,
      {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }
    );
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: res.headers.get('content-type') || 'application/octet-stream',
      originalFilename: path.basename(params.storageKey),
    };
  }

  try {
    const [row] = await params.db
      .select()
      .from(schema.storedObjects)
      .where(eq(schema.storedObjects.storageKey, params.storageKey));

    if (!row) return null;
    const buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    return {
      buffer,
      mimeType: row.mimeType,
      originalFilename: row.originalFilename,
    };
  } catch (error) {
    throw sanitizeDbError(error, 'readObjectBuffer');
  }
}

export async function deleteStoredObject(params: {
  db: AppDatabase;
  storageKey: string;
  storageProvider: string;
  bucketType: BucketType;
}): Promise<void> {
  if (params.storageProvider === 's3') {
    try {
      const client = getS3Client();
      const bucket = process.env.S3_BUCKET as string;
      await client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: params.storageKey })
      );
    } catch {
      // Ignore cleanup errors on remote object removal
    }
    return;
  }

  if (params.storageProvider === 'supabase') {
    const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    const bucket =
      params.bucketType === 'public'
        ? process.env.SUPABASE_PUBLIC_BUCKET || 'portfolio-public'
        : process.env.SUPABASE_PRIVATE_BUCKET || 'portfolio-private';
    try {
      await fetch(`${baseUrl}/storage/v1/object/${bucket}/${params.storageKey}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      });
    } catch {
      // Ignore cleanup errors
    }
    return;
  }

  try {
    await params.db
      .delete(schema.storedObjects)
      .where(eq(schema.storedObjects.storageKey, params.storageKey));
  } catch (error) {
    throw sanitizeDbError(error, 'deleteStoredObject');
  }
}
