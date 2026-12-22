export function getStorage() { return {}; }
export function ref(_s, p) { return { fullPath: p }; }
export function uploadBytesResumable() { return { on: () => {}, then: (f) => Promise.resolve(f && f({})) }; }
export async function getDownloadURL() { return 'about:blank'; }
export async function uploadBytes() { return {}; }
export async function deleteObject() {}
