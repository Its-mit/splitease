import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  deleteUser,
  reauthenticateWithPopup
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  collection,
  query,
  where
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA21-nito08bCIpiYfX4ireSMtsX8uQ4Qk",
  authDomain: "splitease-eta-bay.vercel.app",
  projectId: "splitease-8f152",
  storageBucket: "splitease-8f152.firebasestorage.app",
  messagingSenderId: "910095754535",
  appId: "1:910095754535:web:4820b2b8a10e5ebe9cb502"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const provider = new GoogleAuthProvider();

const isMobileOrPWA =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  window.matchMedia("(display-mode: standalone)").matches;

// Complete any pending mobile redirect login on page load
getRedirectResult(auth).catch((error) => {
  console.error("Redirect login error:", error);
  alert(`Mobile login failed: ${error.code}\n${error.message}`);
});

// Login / Logout
export async function loginWithGoogle() {
  try {
    if (isMobileOrPWA) {
      await signInWithRedirect(auth, provider);
    } else {
      await signInWithPopup(auth, provider);
    }
  } catch (error) {
    if (error.code === "auth/popup-closed-by-user") return;
    console.error("Login error:", error);
    alert(`Login failed: ${error.code}\n${error.message}`);
  }
}

export const logoutUser = () => signOut(auth);
export const onUserChange = (callback) => onAuthStateChanged(auth, callback);

// Create a new online group
export async function createOnlineGroup(groupName, user) {
  const groupId = Math.random().toString(36).substring(2, 8).toUpperCase();
  const groupRef = doc(db, "groups", groupId);
  await setDoc(groupRef, {
    id: groupId,
    name: groupName,
    members: [user.displayName],
    memberUids: [user.uid],
    expenses: [],
    createdAt: Date.now()
  });
  return groupId;
}

// Join an existing group via code or invite link
export async function joinOnlineGroup(groupId, user) {
  const groupRef = doc(db, "groups", groupId.toUpperCase());
  const snap = await getDoc(groupRef);
  if (!snap.exists()) return null;

  await updateDoc(groupRef, {
    members: arrayUnion(user.displayName),
    memberUids: arrayUnion(user.uid)
  });
  return groupId.toUpperCase();
}

// Add an expense to the live group
export async function addOnlineExpense(groupId, expense) {
  const groupRef = doc(db, "groups", groupId);
  await updateDoc(groupRef, {
    expenses: arrayUnion(expense)
  });
}

// Listen for real-time updates from any friend in the group
export function listenToGroup(groupId, callback) {
  const groupRef = doc(db, "groups", groupId);
  return onSnapshot(groupRef, (snap) => {
    if (snap.exists()) callback(snap.data());
  });
}

// Listen to all groups the logged-in user belongs to
export function listenToUserGroups(uid, callback) {
  const q = query(
    collection(db, "groups"),
    where("memberUids", "array-contains", uid)
  );
  return onSnapshot(q, (snapshot) => {
    const groups = [];
    snapshot.forEach((docSnap) => groups.push(docSnap.data()));
    groups.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    callback(groups);
  });
}

// Replace the expenses array (used when deleting an expense)
export async function updateGroupExpenses(groupId, expenses) {
  const groupRef = doc(db, "groups", groupId);
  await updateDoc(groupRef, { expenses });
}

// Save member UPI IDs for direct UPI payments
export async function updateGroupUpis(groupId, memberUpis) {
  const groupRef = doc(db, "groups", groupId);
  await updateDoc(groupRef, { memberUpis });
}


// Remove current user from the group; permanently delete if no members remain
export async function leaveOrDeleteGroup(groupId, user) {
  const groupRef = doc(db, "groups", groupId);
  const snap = await getDoc(groupRef);
  if (!snap.exists()) return;

  const data = snap.data();
  const remainingUids = (data.memberUids || []).filter((uid) => uid !== user.uid);

  if (remainingUids.length === 0) {
    await deleteDoc(groupRef);
  } else {
    await updateDoc(groupRef, {
      memberUids: arrayRemove(user.uid),
      members: arrayRemove(user.displayName)
    });
  }
}

// Fetch all groups a user belongs to once (used before deleting account)
export async function getUserGroupsOnce(uid) {
  const q = query(
    collection(db, "groups"),
    where("memberUids", "array-contains", uid)
  );
  const snapshot = await getDocs(q);
  const groups = [];
  snapshot.forEach((docSnap) => groups.push(docSnap.data()));
  return groups;
}

// Re-verify with Google before sensitive actions like deleting an account
export async function reverifyGoogleUser() {
  const user = auth.currentUser;
  if (!user) return;
  await reauthenticateWithPopup(user, provider);
}

// Permanently delete the user's Firebase Auth account
export async function deleteUserAccount() {
  const user = auth.currentUser;
  if (!user) return;
  await deleteUser(user);
}

// Rename an existing group
export async function updateGroupName(groupId, newName) {
  const groupRef = doc(db, "groups", groupId);
  await updateDoc(groupRef, { name: newName });
}