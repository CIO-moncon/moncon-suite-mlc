// Copiado de Tremor Raw (https://github.com/tremorlabs/tremor, commit ca4d588, Apache-2.0; ver LICENSE y NOTICE.md en esta carpeta).
// Tremor cx [v0.0.0]

import clsx, { type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cx(...args: ClassValue[]) {
  return twMerge(clsx(...args))
}
