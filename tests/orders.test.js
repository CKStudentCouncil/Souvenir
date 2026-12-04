import test from 'node:test'
import assert from 'node:assert/strict'
import { orderListLabel } from '../src/utils/orders.js'

test('the admin list label names the payment bar, then the 交貨 tab', () => {
  assert.equal(orderListLabel(), '')
  assert.equal(orderListLabel({ payment: 'all', delivery: 'all' }), '')
  assert.equal(orderListLabel({ payment: 'unpaid' }), '未付款')
  assert.equal(orderListLabel({ payment: 'paid' }), '已付款')
  assert.equal(orderListLabel({ delivery: 'delivered' }), '已交貨')
  assert.equal(orderListLabel({ delivery: 'undelivered' }), '未交貨')
  assert.equal(orderListLabel({ payment: 'unpaid', delivery: 'delivered' }), '未付款、已交貨')
  assert.equal(orderListLabel({ payment: 'paid', delivery: 'undelivered' }), '已付款、未交貨')
})
