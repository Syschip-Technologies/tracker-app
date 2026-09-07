export const blob = {
  serve: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  put: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  del: () => { throw new Error('Blob storage is unavailable in offline tests'); },
  get: () => { throw new Error('Blob storage is unavailable in offline tests'); }
};
