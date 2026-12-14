// For Firebase JS SDK v7.20.0 and later, measurementId is optional
export const firebaseConfig = {
  apiKey: "AIzaSyDsfiFwoOxTH5hvrpveCKVwrvIddDo8zHw",
  authDomain: "study-quest-arena.firebaseapp.com",
  databaseURL: "https://study-quest-arena-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "study-quest-arena",
  storageBucket: "study-quest-arena.firebasestorage.app",
  messagingSenderId: "112506169714",
  appId: "1:112506169714:web:aa9df89526cc53186e55eb",
  measurementId: "G-EHD9T8J6P3"
};
export const FIREBASE_READY = !Object.values(firebaseConfig).some(v => String(v).includes("YOUR_"));

