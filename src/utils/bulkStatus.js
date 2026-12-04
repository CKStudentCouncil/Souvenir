// Picking orders for 批次標記 on the admin page: by school, then by class
// (students) or office (teachers), then by payment and pickup status.
import { getOrderClass } from './orders.js'

const collator = new Intl.Collator('zh-Hant', { numeric: true })

// The class or office an order is picked up with ('' when it has neither).
export function orderGroup(order) {
  return String(getOrderClass(order) || order?.office || '')
}

// The classes or offices among these orders, in number order, each with how
// many orders it has.
export function groupOptions(orders) {
  const counts = new Map()
  orders.forEach((order) => {
    const group = orderGroup(order)
    if (group) counts.set(group, (counts.get(group) || 0) + 1)
  })
  return [...counts]
    .sort(([a], [b]) => collator.compare(a, b))
    .map(([value, count]) => ({ value, count }))
}

// Class, then seat number, so the list reads like the class roster.
export function bySeat(a, b) {
  return collator.compare(orderGroup(a), orderGroup(b))
    || collator.compare(String(a.number ?? ''), String(b.number ?? ''))
}

// filter: { school, group, payment: 'all' | 'unpaid' | 'paid', delivery: 'all' | 'undelivered' | 'delivered' }
export function matchesBulkFilter(order, { school = 'all', group = 'all', payment = 'all', delivery = 'all' } = {}) {
  if (school !== 'all' && order.school !== school) return false
  if (group !== 'all' && orderGroup(order) !== group) return false
  if (payment === 'unpaid' && order.paid === true) return false
  if (payment === 'paid' && order.paid !== true) return false
  if (delivery === 'undelivered' && order.delivered === true) return false
  if (delivery === 'delivered' && order.delivered !== true) return false
  return true
}

// The orders marking `field` ('paid' | 'delivered') as `value` would change;
// the others already have that status and are left alone.
export function ordersToChange(orders, field, value) {
  return orders.filter((order) => (order[field] === true) !== value)
}
