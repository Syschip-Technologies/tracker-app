let uploadPart: ((partNumber: number, value: Uint8Array) => Promise<unknown>) | null = null;

export function setBlobUploadPartForTesting(
  handler: ((partNumber: number, value: Uint8Array) => Promise<unknown>) | null
) {
  uploadPart = handler;
}

export const blob = {
  serve: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  put: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  del: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  delete: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  get: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  head: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  handleMultipartUpload: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  resumeMultipartUpload: async () => ({
    abort: async () => undefined,
    uploadPart: async (partNumber: number, value: Uint8Array) => {
      if (!uploadPart) throw new Error('Blob multipart upload is unavailable in offline tests');
      return await uploadPart(partNumber, value);
    }
  })
};
