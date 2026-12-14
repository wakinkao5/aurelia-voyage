export {initializeApp} from 'firebase/app'
export {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,
 onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,
 reload,getIdTokenResult,sendEmailVerification,sendPasswordResetEmail,signOut,connectAuthEmulator} from 'firebase/auth'
export {getFirestore,getDocsFromServer,collection,doc,runTransaction,connectFirestoreEmulator} from 'firebase/firestore'
