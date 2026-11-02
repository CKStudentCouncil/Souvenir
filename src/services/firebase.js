import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { initializeFirestore } from 'firebase/firestore'
import { getFunctions } from 'firebase/functions'

const firebaseConfig = {
  apiKey: 'AIzaSyB8PR6m1CjfxX4JH4BEQXJcs2EjSnDssbE',
  authDomain: 'cksc-merchandis.firebaseapp.com',
  projectId: 'cksc-merchandis',
  storageBucket: 'cksc-merchandis.firebasestorage.app',
  messagingSenderId: '294251224185',
  appId: '1:294251224185:web:5b1904f929e6ced3eb08a8',
  measurementId: 'G-J8LM25YKVM'
}

export const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
// Avoid streaming Fetch requests that can fail Safari's access-control checks.
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  useFetchStreams: false
})
// Cloud Functions are deployed to asia-east1 (see functions/index.js).
export const functions = getFunctions(app, 'asia-east1')
