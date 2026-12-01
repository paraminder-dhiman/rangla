import type { CapacitorConfig } from '@capacitor/cli'

// The Android and iPhone apps wrap the same web build in dist/
// appId is permanent once the app is published · letters, numbers and dots only, so it works on both stores
const config: CapacitorConfig = {
  appId: 'io.github.paraminderdhiman.rangla',
  appName: 'Rangla',
  webDir: 'dist',
  backgroundColor: '#EFEBE3',
  android: {
    // Room links shared from the app open the website, so the app never needs mixed content or cleartext
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
  },
}

export default config
