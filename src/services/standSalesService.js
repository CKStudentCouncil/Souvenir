import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp
} from 'firebase/firestore'
import { db } from 'src/services/firebase'

const standSalesRef = collection(db, 'standSales')

// Calls onChange with every stand sale now and again whenever one is added,
// so all phones at the stand share one ledger. Sales still on their way to
// the server are marked `pending`. Returns the function that stops listening.
export function watchStandSales(onChange, onError) {
  return onSnapshot(
    query(standSalesRef, orderBy('soldAt', 'desc')),
    { includeMetadataChanges: true },
    (snapshot) => onChange(snapshot.docs.map((sale) => ({
      id: sale.id,
      ...sale.data({ serverTimestamps: 'estimate' }),
      pending: sale.metadata.hasPendingWrites
    }))),
    onError
  )
}

export async function createStandSale({ soldAt, items, paymentMethod, note }, staff) {
  return addDoc(standSalesRef, {
    soldAt,
    items,
    total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    paymentMethod,
    note,
    createdAt: serverTimestamp(),
    createdBy: staff.uid,
    createdByName: staff.name
  })
}
