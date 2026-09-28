export type MediaUploadStage = 'preparing' | 'uploading' | 'attaching' | 'failed' | 'complete'

export type MediaUploadProgress = {
  current: number
  total: number
  percent: number
  stage: MediaUploadStage
}
