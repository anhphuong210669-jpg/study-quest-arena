// 1) Tao project tai https://console.firebase.google.com
// 2) Bat Authentication > Sign-in method > Anonymous
// 3) Tao Realtime Database, sau do dan thong tin web app vao object ben duoi.
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
export const FIREBASE_READY = !Object.values(firebaseConfig).some(v => String(v).includes("YOUR_"));