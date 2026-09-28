export type StoryMediaUploadStage = 'preparing' | 'uploading' | 'attaching' | 'failed'

export type StoryMediaUploadProgress = {
  current: number
  total: number
  percent: number
  stage: StoryMediaUploadStage
}
