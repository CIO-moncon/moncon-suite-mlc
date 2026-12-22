// ============================================================================
// storage-diferido.js — Firebase Storage bajo demanda
// ----------------------------------------------------------------------------
// El SDK de Storage (46 KB) solo se descarga cuando se sube una foto o video
// (Hallazgos y Terreno). Usa la app que ya inició firebase-config.js.
// ============================================================================
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import './firebase-config.js';

let promesa = null;

export function cargarStorage() {
  if (!promesa) {
    promesa = import("https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js")
      .then((m) => ({
        storage: m.getStorage(getApp()),
        storageRef: m.ref,
        uploadBytesResumable: m.uploadBytesResumable,
        getDownloadURL: m.getDownloadURL
      }))
      .catch((err) => { promesa = null; throw err; });
  }
  return promesa;
}
