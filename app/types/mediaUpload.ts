export type MediaUploadStage = 'preparing' | 'uploading' | 'attaching' | 'failed' | 'complete'

export type MediaUploadProgress = {
  completed: number
  total: number
  percent: number
  stage: MediaUploadStage
}
