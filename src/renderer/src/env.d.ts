/// <reference types="vite/client" />

import type { TroveApi } from '../../shared/types'

declare global {
  interface Window {
    trove: TroveApi
  }
}
