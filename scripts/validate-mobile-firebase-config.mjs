import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const APP_ID = 'co.allmydays.app'
const root = process.cwd()
const androidPath = resolve(root, 'android/app/google-services.json')
const iosPath = resolve(root, 'ios/App/App/GoogleService-Info.plist')
const platform = process.argv[2]
if (platform && !['android', 'ios'].includes(platform)) {
  console.error('[mobile] Choose android or ios, or omit the platform to validate both.')
  process.exit(1)
}

function fail(message) {
  console.error(`[mobile] ${message}`)
  process.exitCode = 1
}

function validateAndroid() {
  if (!existsSync(androidPath)) {
    fail('android/app/google-services.json is required before mobile:sync.')
    return
  }
  try {
    const value = JSON.parse(readFileSync(androidPath, 'utf8'))
    const clients = Array.isArray(value.client) ? value.client : []
    const matchesApp = clients.some(client => client?.client_info?.android_client_info?.package_name === APP_ID)
    if (!matchesApp || !value?.project_info?.project_number) {
      fail(`google-services.json must contain a Firebase client for ${APP_ID}.`)
    }
  } catch {
    fail('android/app/google-services.json is not valid Firebase JSON.')
  }
}

function validateIos() {
  if (!existsSync(iosPath)) {
    fail('ios/App/App/GoogleService-Info.plist is required before mobile:sync.')
    return
  }
  const value = readFileSync(iosPath, 'utf8')
  const bundleId = value.match(/<key>\s*BUNDLE_ID\s*<\/key>\s*<string>\s*([^<]*?)\s*<\/string>/)?.[1]
  const hasAppId = /<key>\s*GOOGLE_APP_ID\s*<\/key>\s*<string>[^<]+<\/string>/.test(value)
  const hasSenderId = /<key>\s*GCM_SENDER_ID\s*<\/key>\s*<string>[^<]+<\/string>/.test(value)
  if (bundleId !== APP_ID || !hasAppId || !hasSenderId) {
    fail(`GoogleService-Info.plist must be a Firebase configuration for ${APP_ID}.`)
  }
}

if (platform !== 'ios') validateAndroid()
if (platform !== 'android') validateIos()
if (process.exitCode) process.exit(process.exitCode)
console.log(`[mobile] Firebase configuration is present for ${platform || 'Android and iOS'}.`)
