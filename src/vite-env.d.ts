/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TRAQ_CLIENT_ID: string;
  readonly VITE_TRAQ_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
