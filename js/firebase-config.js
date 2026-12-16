import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, connectDatabaseEmulator, ref, onValue, set, update, remove, get, push, query, limitToLast, onDisconnect, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getStorage, connectStorageEmulator, ref as storageRef, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";
import { getFunctions, connectFunctionsEmulator, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";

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

export const FUNCTIONS_REGION = "southamerica-west1";

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);

// Conexión exclusiva a Firebase Emulator Suite cuando se navega en localhost/127.0.0.1 con ?emulator=1
try {
  if (typeof window !== "undefined" && window.location) {
    const isLocalHost = window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
    const params = new URLSearchParams(window.location.search);
    if (isLocalHost && params.get("emulator") === "1") {
      try { sessionStorage.setItem("moncon_use_emulator", "1"); } catch (_e) {}
    } else if (isLocalHost && params.get("emulator") === "0") {
      try { sessionStorage.removeItem("moncon_use_emulator"); } catch (_e) {}
    }
    let useEmulator = false;
    try {
      useEmulator = isLocalHost && sessionStorage.getItem("moncon_use_emulator") === "1";
    } catch (_e) {
      useEmulator = isLocalHost && params.get("emulator") === "1";
    }
    if (useEmulator) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectDatabaseEmulator(db, "127.0.0.1", 9000);
      connectFunctionsEmulator(functions, "127.0.0.1", 5001);
      connectStorageEmulator(storage, "127.0.0.1", 9199);
    }
  }
} catch (_err) {}

export { ref, onValue, set, update, remove, get, push, query, limitToLast, onDisconnect, runTransaction, serverTimestamp, storageRef, uploadBytesResumable, getDownloadURL, httpsCallable };
