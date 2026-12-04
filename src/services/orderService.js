import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore'
import { signInAnonymously } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { auth, db, functions } from 'src/services/firebase'
import { parseOrderDate } from 'src/utils/orders'

const createOrder = httpsCallable(functions, 'createOrder')

function newestFirst(a, b) {
  return (parseOrderDate(b.createdAt)?.getTime() || 0) - (parseOrderDate(a.createdAt)?.getTime() || 0)
}

// Prices are recalculated by the createOrder Cloud Function; only item ids,
// quantities and contact details are trusted from the browser. Guests are
// signed in anonymously so the order is tied to this device's account.
export async function submitOrder(orderPayload) {
  if (!auth.currentUser) await signInAnonymously(auth)
  const { data } = await createOrder(orderPayload)
  return data.id
}

export async function fetchAllOrders() {
  const snapshot = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc')))
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// Live version of fetchAllOrders(): calls onChange with every order now and
// again whenever an order is placed, changed or deleted. Returns the function
// that stops listening.
export function watchAllOrders(onChange, onError) {
  return onSnapshot(
    query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    (snapshot) => onChange(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

// Orders placed from this device (the current, possibly anonymous, account).
export async function fetchMyOrders() {
  const uid = auth.currentUser?.uid
  if (!uid) return []
  const snapshot = await getDocs(query(collection(db, 'orders'), where('ownerUid', '==', uid)))
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).sort(newestFirst)
}

// Returns null when the order does not exist or belongs to someone else.
export async function fetchOrderById(orderId) {
  try {
    const snap = await getDoc(doc(db, 'orders', orderId))
    return snap.exists() ? { id: snap.id, ...snap.data() } : null
  } catch (error) {
    if (error.code === 'permission-denied') return null
    throw error
  }
}

const STATUS_FIELDS = {
  delivered: 'delivery',
  paid: 'payment'
}

const STATUS_MESSAGES = {
  delivered: ['已標記為未交貨', '已標記為已交貨'],
  paid: ['已標記為未付款', '已標記為已付款']
}

// Toast text after updateOrderStatus().
export function statusMessage(field, value) {
  return STATUS_MESSAGES[field][value ? 1 : 0]
}

// `delivered` or `paid` and who changed it, as firestore.rules expects.
function statusFields(field, value, staff, at) {
  const prefix = STATUS_FIELDS[field]
  if (!prefix) throw new Error(`Unknown order status: ${field}`)
  return {
    [field]: value,
    [`${prefix}UpdatedAt`]: at,
    [`${prefix}UpdatedBy`]: staff.uid,
    [`${prefix}UpdatedByName`]: staff.name
  }
}

// Sets `delivered` or `paid` and records who changed it. Returns the patch
// with a local timestamp so the page can show it without reloading.
export async function updateOrderStatus(orderId, field, value, staff) {
  await updateDoc(doc(db, 'orders', orderId), statusFields(field, value, staff, serverTimestamp()))
  return statusFields(field, value, staff, new Date())
}

export async function deleteOrderById(orderId) {
  await deleteDoc(doc(db, 'orders', orderId))
}

// Firestore's limit on writes in one batch.
const BATCH_SIZE = 500

// updateOrderStatus() for many orders, a batch at a time. After each batch is
// saved, calls onSaved with its ids and the patch for the page. If a batch
// fails, the earlier ones stay saved.
export async function updateOrdersStatus(orderIds, field, value, staff, onSaved) {
  const update = statusFields(field, value, staff, serverTimestamp())
  for (let i = 0; i < orderIds.length; i += BATCH_SIZE) {
    const ids = orderIds.slice(i, i + BATCH_SIZE)
    const batch = writeBatch(db)
    ids.forEach((id) => batch.update(doc(db, 'orders', id), update))
    await batch.commit()
    onSaved?.(ids, statusFields(field, value, staff, new Date()))
  }
}

// Deletes these orders a batch at a time, calling onProgress with how many are
// gone after each batch. If a batch fails, the earlier ones stay deleted.
export async function deleteOrdersByIds(orderIds, onProgress) {
  for (let i = 0; i < orderIds.length; i += BATCH_SIZE) {
    const batch = writeBatch(db)
    orderIds.slice(i, i + BATCH_SIZE).forEach((id) => batch.delete(doc(db, 'orders', id)))
    await batch.commit()
    onProgress?.(Math.min(i + BATCH_SIZE, orderIds.length))
  }
}
