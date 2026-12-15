export {initializeApp} from 'firebase/app'
export {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,
 onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,
 isSignInWithEmailLink,sendSignInLinkToEmail,signInWithEmailLink,
 reload,getIdTokenResult,sendEmailVerification,sendPasswordResetEmail,signOut,connectAuthEmulator} from 'firebase/auth'
export {getFirestore,getDocsFromServer,getDocFromServer,collection,doc,query,where,limit,serverTimestamp,runTransaction,connectFirestoreEmulator} from 'firebase/firestore'
