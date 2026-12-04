import test from 'node:test'
import assert from 'node:assert/strict'
import { bySeat, groupOptions, matchesBulkFilter, orderGroup, ordersToChange } from '../src/utils/bulkStatus.js'

const orders = [
  { id: 'a', school: '建國中學', class: '110', number: '12', paid: true, delivered: false },
  { id: 'b', school: '建國中學', class: '109', number: '3', paid: false },
  { id: 'c', school: '建國中學', classNumber: '110', number: '2', paid: false, delivered: true },
  { id: 'd', school: '北一女中', class: '110', number: '1', paid: false },
  { id: 'e', school: '建中老師', office: '教務處', paid: true, delivered: true },
  { id: 'f', school: '其他學校或社會人士' }
]

test('classes come from class, older classNumber, or the teacher office', () => {
  assert.equal(orderGroup(orders[0]), '110')
  assert.equal(orderGroup(orders[2]), '110')
  assert.equal(orderGroup(orders[4]), '教務處')
  assert.equal(orderGroup(orders[5]), '')
})

test('class options are counted and sorted by number, skipping orders without one', () => {
  const ck = orders.filter((order) => order.school === '建國中學')
  assert.deepEqual(groupOptions(ck), [{ value: '109', count: 1 }, { value: '110', count: 2 }])
  assert.deepEqual(groupOptions([orders[5]]), [])
  assert.deepEqual(
    groupOptions([{ class: '1010' }, { class: '209' }, { class: '99' }]).map((g) => g.value),
    ['99', '209', '1010']
  )
})

test('filters by school, class, payment and pickup status', () => {
  const pick = (filter) => orders.filter((order) => matchesBulkFilter(order, filter)).map((o) => o.id)
  assert.deepEqual(pick({ school: '建國中學', group: '110' }), ['a', 'c'])
  assert.deepEqual(pick({ school: 'all', group: '110' }), ['a', 'c', 'd'])
  assert.deepEqual(pick({ school: '建國中學', payment: 'unpaid' }), ['b', 'c'])
  assert.deepEqual(pick({ school: '建國中學', delivery: 'undelivered' }), ['a', 'b'])
  assert.deepEqual(pick({ payment: 'paid', delivery: 'delivered' }), ['e'])
})

test('the list reads class by class in seat order', () => {
  const ck = orders.filter((order) => order.school === '建國中學')
  assert.deepEqual([...ck].sort(bySeat).map((o) => o.id), ['b', 'c', 'a'])
})

test('only orders whose status would change are written', () => {
  assert.deepEqual(ordersToChange(orders, 'paid', true).map((o) => o.id), ['b', 'c', 'd', 'f'])
  assert.deepEqual(ordersToChange(orders, 'paid', false).map((o) => o.id), ['a', 'e'])
  assert.deepEqual(ordersToChange(orders, 'delivered', true).map((o) => o.id), ['a', 'b', 'd', 'f'])
})
