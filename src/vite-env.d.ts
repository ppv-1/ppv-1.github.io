/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  /** "authPort,firestorePort"; honoured only when DEV is true. */
  readonly VITE_FIREBASE_EMULATORS?: string
}
