const fail = async () => {
  throw new Error('hub:blob is unavailable in Capacitor static builds.')
}

export const blob = {
  get: fail,
  head: fail,
  put: fail,
  delete: fail,
  handleMultipartUpload: fail
}
