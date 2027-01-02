// SDK falso de Firebase para pruebas en navegador (sin red, sin base real).
export function initializeApp(cfg) { return { options: cfg || {} }; }
export function getApp() { return { options: {} }; }
