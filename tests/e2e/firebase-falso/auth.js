const usuario = {
  uid: 'u-prueba', email: 'prueba@ndtcpf.cl', emailVerified: true, displayName: 'Usuario de prueba',
  getIdToken: async () => 'token-prueba', reload: async () => {}
};
const auth = { currentUser: usuario };
export function getAuth() { return auth; }
export function onAuthStateChanged(_a, cb) { setTimeout(() => cb(usuario), 0); return () => {}; }
export async function setPersistence() {}
export const browserLocalPersistence = {};
export async function signOut() { auth.currentUser = null; }
export async function signInWithEmailAndPassword() { return { user: usuario }; }
export async function sendPasswordResetEmail() {}
export async function createUserWithEmailAndPassword() { return { user: usuario }; }
export async function sendEmailVerification() {}
export async function updateProfile() {}
export async function deleteUser() {}
