// Small helpers for displaying orders.

export function parseOrderDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value.toDate === 'function') return value.toDate()
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatOrderDate(value) {
  const date = parseOrderDate(value)
  return date ? date.toLocaleString() : ''
}

// Older orders stored the class as `classNumber`.
export function getOrderClass(order) {
  return order?.class || order?.classNumber || ''
}

// Labels of the admin list filters: the 交貨 tabs and the 付款狀態 bar.
export const ORDER_STATUS_LABELS = { delivered: '已交貨', undelivered: '未交貨', paid: '已付款', unpaid: '未付款' }

// What the admin list shows, e.g. '未付款、未交貨'; '' for every order.
// payment: 'all' | 'unpaid' | 'paid', delivery: 'all' | 'undelivered' | 'delivered'
export function orderListLabel({ payment = 'all', delivery = 'all' } = {}) {
  return [ORDER_STATUS_LABELS[payment], ORDER_STATUS_LABELS[delivery]].filter(Boolean).join('、')
}

export function countItems(items = []) {
  return items.reduce((total, item) => total + Number(item.quantity || 0), 0)
}

// Link encoded in the pickup QR codes: staff scan it to open the order in the admin view.
export function orderAdminUrl(orderId) {
  return `${window.location.origin}/admin/orders/${orderId}`
}
