import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, set, update, remove, get, push, query, limitToLast, onDisconnect, orderByChild, equalTo, startAt, endAt } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBd5MEZdMmgzBs1xCyeGYeKtQx5gJIeY3w",
  authDomain: "dashboard-vulnerabilidades-mlc.firebaseapp.com",
  databaseURL: "https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com",
  projectId: "dashboard-vulnerabilidades-mlc",
  storageBucket: "dashboard-vulnerabilidades-mlc.firebasestorage.app",
  messagingSenderId: "1043912631590",
  appId: "1:1043912631590:web:14638fc1503882f1268de7",
  measurementId: "G-MBLS9ZNJJL"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const auth = getAuth(app);
export { ref, onValue, set, update, remove, get, push, query, limitToLast, onDisconnect, orderByChild, equalTo, startAt, endAt };

// Firebase Storage (46 KB) ya no se carga en todas las páginas: se pide solo al
// subir una foto o video, con cargarStorage() de ./storage-diferido.js.
// Estos nombres quedan por compatibilidad con módulos en caché de versiones previas.
export let storage = null;
let storageMod = null;
async function asegurarStorage() {
  if (!storageMod) {
    storageMod = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js");
    storage = storageMod.getStorage(app);
  }
  return storageMod;
}
export function storageRef(...args) {
  if (!storageMod) { asegurarStorage(); throw new Error('Storage aún cargando; reintente.'); }
  return storageMod.ref(...args);
}
export function uploadBytesResumable(...args) {
  if (!storageMod) { asegurarStorage(); throw new Error('Storage aún cargando; reintente.'); }
  return storageMod.uploadBytesResumable(...args);
}
export function getDownloadURL(...args) {
  return asegurarStorage().then((m) => m.getDownloadURL(...args));
}
