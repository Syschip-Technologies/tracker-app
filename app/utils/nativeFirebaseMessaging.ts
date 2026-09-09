import { registerPlugin } from '@capacitor/core'
import type { FirebaseMessagingPlugin } from '@capacitor-firebase/messaging'

// Register only the native bridge. Importing the package's browser fallback
// would pull Firebase Web Messaging into normal web/SSR builds even though
// browser push is intentionally outside this app's delivery contract.
export const FirebaseMessaging = registerPlugin<FirebaseMessagingPlugin>('FirebaseMessaging')
