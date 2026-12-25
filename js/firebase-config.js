// Firebase web config for project "library-edb4f".
// These values are NOT secrets: access is protected by Firestore security rules
// (firebase/firestore.rules) and Firebase Auth, not by hiding keys.
export const firebaseConfig = {
  apiKey: "AIzaSyAmw8GkXfKy4kAnbV_2QK_bmSIyi2Lhqiw",
  authDomain: "library-edb4f.firebaseapp.com",
  projectId: "library-edb4f",
  storageBucket: "library-edb4f.firebasestorage.app",
  messagingSenderId: "907469490218",
  appId: "1:907469490218:web:fe9c6854084b8f03441b53",
  measurementId: "G-M241CHQ3NN"
};
export const configured = !firebaseConfig.apiKey.startsWith("YOUR_");     