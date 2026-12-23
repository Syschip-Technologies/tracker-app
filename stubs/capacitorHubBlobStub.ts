import type { BlobStorage } from '@nuxthub/core/blob'

const fail = async () => {
  throw new Error('hub:blob is unavailable in Capacitor static builds.')
}

type ServerBlobMethods = Pick<BlobStorage,
  'get' | 'head' | 'put' | 'delete' | 'list' | 'handleMultipartUpload'
  | 'createMultipartUpload' | 'resumeMultipartUpload'
>

export const blob: ServerBlobMethods = {
  get: fail,
  head: fail,
  put: fail,
  delete: fail,
  list: fail,
  handleMultipartUpload: fail,
  createMultipartUpload: fail,
  resumeMultipartUpload: fail
}
