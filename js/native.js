// The Android app (v358, app 2.0): the site runs in the app's own WebView and
// reaches the phone through window.CTCNative (chess-app-native, CtcBridge.java).
// In a browser none of this exists and every caller keeps its web path.
// Answers that take time come back through window.CTCNativeDone(id, json).

export const NATIVE = typeof window !== 'undefined' && !!window.CTCNative;
// The iPhone app (ios/, Bridge.swift) has the same CTCNative; only Android had
// a browser version before it (the move-from-Chrome sheet, Downloads).
export const NATIVE_IOS = NATIVE && window.CTCNative.platform === 'ios';
export const NATIVE_ANDROID = NATIVE && !NATIVE_IOS;

const waiting = new Map();
let seq = 0;
if (NATIVE) {
  window.CTCNativeDone = (id, r) => { const w = waiting.get(id); if (w) { waiting.delete(id); w(r || {}); } };
}
const ask = method => new Promise(res => { const id = 'n' + (++seq); waiting.set(id, res); window.CTCNative[method](id); });

// Android's own Google sign-in → the Google ID token for Firebase. A closed
// sheet throws the same code as a closed popup, so the sign-in screen stays
// quiet about it.
export async function nativeGoogleIdToken() {
  const r = await ask('googleSignIn');
  if (r.idToken) return r.idToken;
  const e = new Error(r.error || 'failed');
  e.code = r.error === 'cancelled' ? 'auth/popup-closed-by-user' : r.error === 'no-account' ? 'native/no-account' : 'native/google-failed';
  throw e;
}

const base64 = blob => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).split(',')[1] || '');
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});

// Files through the phone's share sheet (Files, Drive, WhatsApp…).
export async function nativeShareFiles(files, title = '') {
  const list = await Promise.all(files.map(async f => ({ name: f.name, mime: f.type || 'application/octet-stream', data: await base64(f) })));
  return window.CTCNative.shareFiles(JSON.stringify(list), title);
}

// A big file into Downloads, piece by piece (app 2.0.2). Older versions of the
// app cannot: nativeCanSaveBig says so. Throws when the phone has no room.
export const nativeCanSaveBig = NATIVE && typeof window.CTCNative.saveBegin === 'function';
const PIECE = 1536 * 1024;
export async function nativeSaveBig(blob, name, onStep = () => {}) {
  if (!window.CTCNative.saveBegin(name, 'application/octet-stream')) throw new Error('no-file');
  try {
    for (let at = 0; at < blob.size; at += PIECE) {
      if (!window.CTCNative.saveChunk(await base64(blob.slice(at, at + PIECE)))) throw new Error('no-room');
      onStep(Math.min(1, (at + PIECE) / blob.size));
    }
  } catch (e) { window.CTCNative.saveEnd(false); throw e; }
  if (!window.CTCNative.saveEnd(true)) throw new Error('no-file');
}
export const nativeShareSaved = title => window.CTCNative.shareSaved(title);

export function nativeShareText(text, title = '') { window.CTCNative.shareText(text, title); }

// A file the phone shared or opened with CTC, as a File, or null.
export function nativeIncomingFile() {
  const s = window.CTCNative.takeIncomingFile();
  if (!s) return null;
  const { name, type, data } = JSON.parse(s);
  const bin = atob(data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type });
}

export const nativeNotifyPermission = () => window.CTCNative.notifyPermission();
export const nativeAskNotify = async () => (await ask('requestNotifyPermission')).value || 'denied';
// The daily reminder, scheduled on the phone: { on, hour, lastDate, title, body }.
export const nativeSetReminder = o => window.CTCNative.setReminder(JSON.stringify(o));
