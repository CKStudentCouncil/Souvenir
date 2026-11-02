<template>
  <div class="stand-page">
    <header class="stand-header">
      <div>
        <p class="eyebrow">後台管理</p>
        <h1>校慶銷售登記</h1>
      </div>
      <label class="date-field" :class="{ 'is-backfill': isBackfill }">
        <span>售出日期</span>
        <input v-model="form.soldAt" type="date" :max="today" required @keydown.enter.prevent>
      </label>
    </header>
    <p v-if="isBackfill" class="backfill-note" role="status">
      正在補登 {{ dayLabel(form.soldAt) }}的銷售
      <button type="button" class="text-button" @click="form.soldAt = today">改回今天</button>
    </p>

    <form class="register" @submit.prevent="saveSale">
      <section class="products" aria-labelledby="products-title">
        <div class="section-title">
          <h2 id="products-title">商品</h2>
          <span>點一下加一件・以原價計算</span>
        </div>

        <div
          v-for="product in sizedProducts"
          :key="product.id"
          class="sized-card"
          :class="{ 'is-picked': productQuantity(product) }"
        >
          <div class="sized-head">
            <strong>{{ product.name }}</strong>
            <span class="sized-price num">{{ formatCurrency(product.price) }}</span>
            <span v-if="productQuantity(product)" class="count num">{{ productQuantity(product) }}</span>
          </div>
          <div class="size-grid" role="group" :aria-label="`${product.name}尺寸`">
            <button
              v-for="variant in product.variants"
              :key="variant.id"
              type="button"
              class="size-button"
              :class="{ 'is-picked': quantityOf(variant.id) }"
              :aria-label="pickLabel(variant)"
              @click="addOne(variant)"
            >
              {{ variant.size }}
              <span v-if="quantityOf(variant.id)" class="count num" aria-hidden="true">
                {{ quantityOf(variant.id) }}
              </span>
            </button>
          </div>
        </div>

        <div class="tile-grid">
          <button
            v-for="product in simpleProducts"
            :key="product.id"
            type="button"
            class="tile"
            :class="{ 'is-picked': quantityOf(product.id) }"
            :aria-label="pickLabel(product.variants[0])"
            @click="addOne(product.variants[0])"
          >
            <span v-if="product.category !== product.name" class="tile-category">{{ product.category }}</span>
            <strong>{{ product.name }}</strong>
            <span class="tile-price num">{{ formatCurrency(product.price) }}</span>
            <span v-if="quantityOf(product.id)" class="count num" aria-hidden="true">
              {{ quantityOf(product.id) }}
            </span>
          </button>
        </div>
      </section>

      <section v-if="lines.length" aria-labelledby="cart-title">
        <div class="section-title">
          <h2 id="cart-title">本筆內容</h2>
          <button type="button" class="text-button" @click="resetSale">清空</button>
        </div>
        <ul class="cart-lines">
          <li v-for="line in lines" :key="line.id">
            <span class="line-name">{{ line.label }}</span>
            <span class="stepper">
              <button type="button" :aria-label="`${line.label}少一件`" @click="removeOne(line)">
                <q-icon name="remove" size="18px" />
              </button>
              <span class="num">{{ line.quantity }}</span>
              <button type="button" :aria-label="`${line.label}多一件`" @click="addOne(line)">
                <q-icon name="add" size="18px" />
              </button>
            </span>
            <span class="line-amount num">{{ formatCurrency(line.price * line.quantity) }}</span>
          </li>
        </ul>
      </section>

      <section aria-labelledby="payment-title">
        <div class="section-title">
          <h2 id="payment-title">付款</h2>
        </div>
        <div class="segmented" role="radiogroup" aria-labelledby="payment-title">
          <label
            v-for="method in PAYMENT_METHODS"
            :key="method.value"
            :class="{ 'is-active': form.paymentMethod === method.value }"
          >
            <input v-model="form.paymentMethod" type="radio" name="payment-method" :value="method.value">
            {{ method.label }}
          </label>
        </div>

        <div v-if="cashShown" class="cash">
          <span class="cash-label">收款</span>
          <div class="tender-row">
            <button
              v-for="amount in tenderOptions"
              :key="amount"
              type="button"
              class="tender num"
              :class="{ 'is-picked': !digits && received === amount }"
              @click="pickTender(amount)"
            >
              {{ amount === total ? '剛好' : formatNumber(amount) }}
            </button>
          </div>
          <button
            type="button"
            class="amount-display"
            :class="{ 'is-open': keypadOpen, 'is-picked': digits }"
            aria-controls="cash-keypad"
            :aria-expanded="keypadOpen"
            @click="toggleKeypad"
          >
            <span>其他金額</span>
            <strong class="num" :class="{ 'is-empty': !digits }" aria-live="polite">
              {{ digits ? formatCurrency(Number(digits)) : '輸入金額' }}
            </strong>
          </button>
          <div
            v-if="keypadOpen"
            id="cash-keypad"
            ref="keypad"
            class="keypad"
            role="group"
            aria-label="輸入收款金額"
          >
            <button
              v-for="key in KEYPAD_KEYS"
              :key="key"
              type="button"
              class="keypad-key num"
              :aria-label="key === 'back' ? '刪除一位' : undefined"
              @click="pressKey(key)"
            >
              <q-icon v-if="key === 'back'" name="backspace" size="22px" />
              <template v-else>{{ key }}</template>
            </button>
            <button type="button" class="keypad-done" @click="keypadOpen = false">完成</button>
          </div>
          <p v-if="received" class="change" :class="{ 'is-short': change < 0 }">
            <span>{{ change < 0 ? '還差' : '找零' }}</span>
            <strong class="num">{{ formatCurrency(Math.abs(change)) }}</strong>
          </p>
        </div>

        <button v-if="!noteOpen" type="button" class="text-button add-note" @click="openNote">
          ＋ 加備註
        </button>
        <label v-else class="note-field">
          <span>備註</span>
          <textarea
            ref="noteInput"
            v-model.trim="form.note"
            maxlength="500"
            rows="2"
            placeholder="例如：現金短少、退貨或其他說明"
          />
        </label>
      </section>

      <div class="checkout-bar">
        <p v-if="barError" class="bar-error" role="alert">{{ barError }}</p>
        <div class="bar-row">
          <div class="bar-summary" aria-live="polite">
            <span>{{ barCaption }}</span>
            <strong class="num">{{ formatCurrency(total) }}</strong>
          </div>
          <button class="bar-submit" type="submit" :disabled="!lines.length || saving">
            {{ saving ? '登記中…' : '登記' }}
          </button>
        </div>
      </div>
    </form>

    <section class="ledger" aria-labelledby="ledger-title">
      <div class="section-title">
        <h2 id="ledger-title">銷售紀錄</h2>
        <span v-if="!loading && !loadError" class="live"><span class="live-dot" />即時同步</span>
      </div>
      <div class="day-tabs" role="group" aria-label="顯示日期">
        <button
          v-for="day in [...days, 'all']"
          :key="day"
          type="button"
          :class="{ 'is-active': selectedDay === day }"
          :aria-pressed="selectedDay === day"
          @click="selectedDay = day"
        >
          {{ day === 'all' ? '全部' : dayLabel(day) }}
        </button>
      </div>

      <p v-if="loading" class="ledger-empty">載入中…</p>
      <p v-else-if="loadError" class="ledger-empty is-error" role="alert">{{ loadError }}</p>
      <p v-else-if="!daySales.length" class="ledger-empty">
        {{ selectedDay === 'all' ? '尚未有攤位銷售紀錄。' : '這天還沒有銷售紀錄。' }}
      </p>
      <template v-else>
        <div class="summary">
          <div class="summary-total">
            <strong class="num">{{ formatCurrency(summary.total) }}</strong>
            <span>{{ summary.count }} 筆・{{ summary.pieces }} 件</span>
          </div>
          <dl class="payment-split">
            <div v-for="method in PAYMENT_METHODS" :key="method.value">
              <dt>{{ method.label }}</dt>
              <dd class="num">{{ formatNumber(summary.byPayment[method.value]) }}</dd>
            </div>
          </dl>
          <ul class="tally">
            <li v-for="row in summary.products" :key="row.key">
              <span class="tally-name">{{ row.name }}</span>
              <span class="tally-sizes">
                {{ row.sizes.map((size) => `${size.size} ${size.quantity}`).join('・') }}
              </span>
              <span class="num">{{ row.quantity }} 件</span>
            </li>
          </ul>
        </div>

        <ol class="sale-list">
          <li
            v-for="sale in daySales"
            :key="sale.id"
            class="sale-row"
            :class="{ 'is-new': sale.id === lastSavedId }"
          >
            <div class="sale-when num">
              <span v-if="selectedDay === 'all'">{{ shortDate(sale.soldAt) }}</span>
              <span>{{ timeLabel(sale) }}</span>
            </div>
            <div>
              <p class="sale-items">{{ itemsLabel(sale.items) }}</p>
              <p class="sale-meta">
                {{ PAYMENT_LABELS[sale.paymentMethod] || '其他' }}・{{ sale.createdByName || '管理員'
                }}<span v-if="sale.pending" class="pending">・同步中</span>
              </p>
              <p v-if="sale.note" class="sale-note">{{ sale.note }}</p>
            </div>
            <strong class="sale-total num">{{ formatCurrency(sale.total) }}</strong>
          </li>
        </ol>
      </template>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { productPageConfigs, products } from 'shared/catalog'
import { taiwanDate } from 'shared/format'
import { useAuthStore } from 'src/stores/auth'
import { useToastStore } from 'src/stores/toast'
import { createStandSale, watchStandSales } from 'src/services/standSalesService'
import { parseOrderDate } from 'src/utils/orders'

const auth = useAuthStore()
const toast = useToastStore()

const PAYMENT_METHODS = [
  { value: 'cash', label: '現金' },
  { value: 'transfer', label: '轉帳' },
  { value: 'other', label: '其他' }
]
const PAYMENT_LABELS = Object.fromEntries(PAYMENT_METHODS.map(({ value, label }) => [value, label]))

// Firestore rules cap one line of a sale at 999 pieces, and a sale at 10
// lines: they check each line separately within a per-request budget
const MAX_QUANTITY = 999
const MAX_LINES = 10

// The received-amount keypad, laid out like a calculator; up to NT$ 999,999
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back']
const MAX_DIGITS = 6

// The stand charges the original price (orPrice), not the pre-order price.
// Clothing is sold by size, so each size is its own item with the same id as
// online; everything else is one item per product. Home page order.
const catalog = products.map((product) => {
  const config = productPageConfigs[product.id]
  const sized = config?.type === 'sized'
  const variants = sized
    ? config.variants.map((variant, index) => {
      const { size } = config.sizeData[index]
      return { id: variant.id, name: variant.name, label: `${product.name} ${size}`, size, price: variant.orPrice }
    })
    : [{ id: product.id, name: product.name, label: product.name, price: product.orPrice }]
  return { id: product.id, name: product.name, category: product.category, price: product.orPrice, sized, variants }
})
const sizedProducts = catalog.filter((product) => product.sized)
const simpleProducts = catalog.filter((product) => !product.sized)
const itemById = new Map(catalog.flatMap((product) => product.variants.map((variant) => [variant.id, variant])))

const today = ref(taiwanDate())
const form = ref({ soldAt: today.value, paymentMethod: 'cash', note: '' })
// Items in this sale, in the order they were tapped: catalog item + quantity
const lines = ref([])
const received = ref(null)
// The amount typed on the keypad; empty when a quick amount was picked
const digits = ref('')
const keypadOpen = ref(false)
const keypad = ref(null)
const noteOpen = ref(false)
const noteInput = ref(null)
const saving = ref(false)
const barError = ref('')

const sales = ref([])
const loading = ref(true)
const loadError = ref('')
// A YYYY-MM-DD from `days`, or 'all'
const selectedDay = ref(today.value)
const lastSavedId = ref('')

const isBackfill = computed(() => form.value.soldAt !== today.value)
const total = computed(() => itemsTotal(lines.value))
const itemCount = computed(() => lines.value.reduce((sum, line) => sum + line.quantity, 0))
const change = computed(() => (Number(received.value) || 0) - total.value)
const cashShown = computed(() => form.value.paymentMethod === 'cash' && total.value > 0)

// What a buyer is likely to hand over: the exact amount, then the next round
// hundred, five hundred and thousands
const tenderOptions = computed(() => {
  const amount = total.value
  const thousand = Math.ceil(amount / 1000) * 1000
  const options = [amount, Math.ceil(amount / 100) * 100, Math.ceil(amount / 500) * 500, thousand, thousand + 1000]
  return [...new Set(options)].slice(0, 4)
})

const barCaption = computed(() => {
  if (!lines.value.length) return '尚未選擇商品'
  const showChange = form.value.paymentMethod === 'cash' && received.value && change.value >= 0
  return `${itemCount.value} 件${showChange ? `・找零 ${formatCurrency(change.value)}` : ''}`
})

const days = computed(() =>
  [...new Set([today.value, ...sales.value.map((sale) => sale.soldAt)])].sort().reverse()
)

const daySales = computed(() =>
  sales.value
    .filter((sale) => selectedDay.value === 'all' || sale.soldAt === selectedDay.value)
    .sort((a, b) => b.soldAt.localeCompare(a.soldAt) || createdTime(b) - createdTime(a))
)

// The selected day added up: money per payment method for the cash count,
// then pieces per product and size for the stock check
const summary = computed(() => {
  const byPayment = { cash: 0, transfer: 0, other: 0 }
  const counts = new Map()
  daySales.value.forEach((sale) => {
    byPayment[PAYMENT_LABELS[sale.paymentMethod] ? sale.paymentMethod : 'other'] += sale.total
    sale.items.forEach((item) => {
      const count = counts.get(item.id) || { name: item.name, quantity: 0 }
      count.quantity += item.quantity
      counts.set(item.id, count)
    })
  })

  const counted = (id) => counts.get(id)?.quantity || 0
  const known = catalog.map((product) => ({
    key: product.id,
    name: product.name,
    quantity: product.variants.reduce((sum, variant) => sum + counted(variant.id), 0),
    sizes: product.sized
      ? product.variants.map((variant) => ({ size: variant.size, quantity: counted(variant.id) }))
        .filter((size) => size.quantity)
      : []
  }))
  // Items that have left the catalog since they were sold
  const unknown = [...counts]
    .filter(([id]) => !itemById.has(id))
    .map(([id, count]) => ({ key: id, name: count.name, quantity: count.quantity, sizes: [] }))

  return {
    total: byPayment.cash + byPayment.transfer + byPayment.other,
    count: daySales.value.length,
    pieces: [...counts.values()].reduce((sum, count) => sum + count.quantity, 0),
    byPayment,
    products: [...known, ...unknown].filter((row) => row.quantity)
  }
})

function itemsTotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0)
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-TW')
}

function formatCurrency(value) {
  return `NT$ ${formatNumber(value)}`
}

function createdTime(sale) {
  return parseOrderDate(sale.createdAt)?.getTime() || 0
}

function dayLabel(day) {
  if (day === today.value) return '今天'
  const [year, month, date] = day.split('-').map(Number)
  const weekday = '日一二三四五六'[new Date(year, month - 1, date).getDay()]
  return `${month}/${date}（${weekday}）`
}

function shortDate(day) {
  const [, month, date] = day.split('-').map(Number)
  return `${month}/${date}`
}

// Entry time, or 補登 for a sale entered on a later day than it was sold
function timeLabel(sale) {
  const created = parseOrderDate(sale.createdAt)
  if (!created) return ''
  if (taiwanDate(created) !== sale.soldAt) return '補登'
  return created.toLocaleTimeString('zh-TW', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Taipei'
  })
}

function itemsLabel(items) {
  return items.map((item) => `${itemById.get(item.id)?.label || item.name} ×${item.quantity}`).join('、')
}

function quantityOf(itemId) {
  return lines.value.find((line) => line.id === itemId)?.quantity || 0
}

function productQuantity(product) {
  return product.variants.reduce((sum, variant) => sum + quantityOf(variant.id), 0)
}

function pickLabel(item) {
  const quantity = quantityOf(item.id)
  return `${item.label}，${formatCurrency(item.price)}${quantity ? `，已選 ${quantity} 件` : ''}`
}

function addOne(item) {
  barError.value = ''
  const line = lines.value.find((candidate) => candidate.id === item.id)
  if (line) line.quantity = Math.min(line.quantity + 1, MAX_QUANTITY)
  else if (lines.value.length >= MAX_LINES) barError.value = `一筆最多 ${MAX_LINES} 種商品，請先登記這筆，其餘另登一筆。`
  else lines.value.push({ ...itemById.get(item.id), quantity: 1 })
}

function removeOne(item) {
  const index = lines.value.findIndex((line) => line.id === item.id)
  if (index === -1) return
  if (lines.value[index].quantity > 1) lines.value[index].quantity -= 1
  else lines.value.splice(index, 1)
}

function pickTender(amount) {
  received.value = amount
  digits.value = ''
  keypadOpen.value = false
}

async function toggleKeypad() {
  keypadOpen.value = !keypadOpen.value
  if (!keypadOpen.value) return
  await nextTick()
  keypad.value?.scrollIntoView({ block: 'nearest' })
}

function pressKey(key) {
  const next = key === 'back' ? digits.value.slice(0, -1) : digits.value + key
  // No leading zeros, and nothing past MAX_DIGITS
  if (next === digits.value || next.startsWith('0') || next.length > MAX_DIGITS) return
  digits.value = next
  received.value = next ? Number(next) : null
}

// A laptop at the stand can use its own keyboard while the keypad is open
function typeOnKeypad(event) {
  if (!keypadOpen.value || !cashShown.value || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.target.closest?.('input, textarea, select')) return
  if (/^\d$/.test(event.key)) pressKey(event.key)
  else if (event.key === 'Backspace') pressKey('back')
  else if (event.key === 'Enter' || event.key === 'Escape') keypadOpen.value = false
  else return
  event.preventDefault()
}

async function openNote() {
  noteOpen.value = true
  await nextTick()
  noteInput.value?.focus()
}

// Clears the sale but keeps the date, so a run of back-filled sales stays
// on the day being entered
function resetSale() {
  lines.value = []
  received.value = null
  digits.value = ''
  keypadOpen.value = false
  noteOpen.value = false
  barError.value = ''
  form.value = { soldAt: form.value.soldAt, paymentMethod: 'cash', note: '' }
}

async function saveSale() {
  if (!lines.value.length || saving.value) return
  barError.value = ''
  saving.value = true
  const { soldAt, paymentMethod, note } = form.value
  const confirmation = `已登記 ${formatCurrency(total.value)}` +
    (paymentMethod === 'cash' && received.value && change.value > 0 ? `・找零 ${formatCurrency(change.value)}` : '')
  try {
    const saved = await createStandSale(
      {
        soldAt,
        items: lines.value.map(({ id, name, price, quantity }) => ({ id, name, price, quantity })),
        paymentMethod,
        note
      },
      { uid: auth.user.uid, name: auth.displayName }
    )
    toast.show(confirmation)
    lastSavedId.value = saved.id
    selectedDay.value = soldAt
    resetSale()
  } catch (error) {
    console.error('Saving stand sale failed:', error)
    barError.value = '登記失敗，請確認網路連線後再按一次。'
  } finally {
    saving.value = false
  }
}

// Phones at the stand stay open overnight: when the page comes back on a new
// day, move to it unless staff picked another date to back-fill
function refreshToday() {
  const now = taiwanDate()
  if (document.visibilityState !== 'visible' || now === today.value) return
  if (form.value.soldAt === today.value) form.value.soldAt = now
  if (selectedDay.value === today.value) selectedDay.value = now
  today.value = now
}

let stopWatching = null

onMounted(() => {
  stopWatching = watchStandSales(
    (list) => {
      sales.value = list.map((sale) => ({ ...sale, total: itemsTotal(sale.items) }))
      loading.value = false
      loadError.value = ''
    },
    (error) => {
      console.error('Loading stand sales failed:', error)
      loadError.value = '無法載入銷售紀錄，請重新整理頁面。'
      loading.value = false
    }
  )
  document.addEventListener('visibilitychange', refreshToday)
  document.addEventListener('keydown', typeOnKeypad)
})

onBeforeUnmount(() => {
  stopWatching?.()
  document.removeEventListener('visibilitychange', refreshToday)
  document.removeEventListener('keydown', typeOnKeypad)
})
</script>

<style scoped>
@import 'src/css/standsalespage.scss';
</style>
