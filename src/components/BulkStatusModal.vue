<template>
  <div
    class="modal-overlay"
    @click.self="close"
  >
    <div
      class="modal bulk-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-title"
    >
      <div class="bulk-head">
        <h2 id="bulk-title">批次標記</h2>

        <div class="bulk-filters">
          <div class="filter-block">
            <label for="bulk-school">學校</label>
            <select
              id="bulk-school"
              v-model="filter.school"
              :disabled="busy"
            >
              <option value="all">全部學校</option>
              <option
                v-for="name in schools"
                :key="name"
                :value="name"
              >
                {{ name }}
              </option>
            </select>
          </div>

          <div
            v-if="groups.length"
            class="filter-block"
          >
            <label for="bulk-group">{{ groupLabel }}</label>
            <select
              id="bulk-group"
              v-model="filter.group"
              :disabled="busy"
            >
              <option value="all">全部{{ groupLabel }}（{{ schoolOrders.length }}）</option>
              <option
                v-for="group in groups"
                :key="group.value"
                :value="group.value"
              >
                {{ group.value }}（{{ group.count }}）
              </option>
            </select>
          </div>
        </div>

        <div class="bulk-status-filters">
          <div>
            <span class="field-label">付款狀態</span>
            <div class="type-options" role="group" aria-label="付款狀態">
              <button
                v-for="option in PAYMENT_OPTIONS"
                :key="option.value"
                type="button"
                class="type-option"
                :class="{ active: filter.payment === option.value }"
                :aria-pressed="filter.payment === option.value"
                :disabled="busy"
                @click="filter.payment = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
          <div>
            <span class="field-label">交貨狀態</span>
            <div class="type-options" role="group" aria-label="交貨狀態">
              <button
                v-for="option in DELIVERY_OPTIONS"
                :key="option.value"
                type="button"
                class="type-option"
                :class="{ active: filter.delivery === option.value }"
                :aria-pressed="filter.delivery === option.value"
                :disabled="busy"
                @click="filter.delivery = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="bulk-list">
        <label
          v-if="visibleOrders.length"
          class="bulk-row bulk-all"
        >
          <input
            type="checkbox"
            :checked="allSelected"
            :indeterminate="someSelected"
            :disabled="busy"
            @change="toggleAll($event.target.checked)"
          >
          <span>全選（<span class="num">{{ visibleOrders.length }}</span> 筆）</span>
        </label>

        <label
          v-for="order in visibleOrders"
          :key="order.id"
          class="bulk-row"
          :class="{ selected: selectedIds.has(order.id) }"
        >
          <input
            type="checkbox"
            :checked="selectedIds.has(order.id)"
            :disabled="busy"
            @change="toggle(order.id, $event.target.checked)"
          >
          <span class="bulk-who">
            <span class="bulk-name">
              <span
                v-if="seatLabel(order)"
                class="bulk-seat num"
              >{{ seatLabel(order) }}</span>
              {{ order.customerName || '（未填姓名）' }}
            </span>
            <span class="bulk-items">{{ itemsLabel(order) }}</span>
          </span>
          <span class="bulk-side">
            <span class="num">NT$ {{ order.finalTotal }}</span>
            <span class="bulk-pills">
              <span class="pill" :class="order.paid ? 'done' : 'todo'">{{ order.paid ? '已付款' : '未付款' }}</span>
              <span class="pill" :class="order.delivered ? 'done' : 'todo'">{{ order.delivered ? '已交貨' : '未交貨' }}</span>
            </span>
          </span>
        </label>

        <p
          v-if="!visibleOrders.length"
          class="empty bulk-empty"
        >
          沒有符合條件的訂單
        </p>
      </div>

      <div class="bulk-foot">
        <p class="bulk-summary" role="status">
          已選 <span class="num">{{ selectedOrders.length }}</span> 筆・商品
          <span class="num">{{ selectedItems }}</span> 件・金額
          <span class="num">NT$ {{ selectedTotal }}</span>
          <template v-if="unpaidTotal !== selectedTotal">
            （未付款 <span class="num">NT$ {{ unpaidTotal }}</span>）
          </template>
        </p>

        <div class="bulk-actions">
          <button
            v-for="action in PRIMARY_ACTIONS"
            :key="action.key"
            type="button"
            class="btn"
            :disabled="!selectedOrders.length || busy"
            @click="markSelected(action)"
          >
            {{ working === action.key ? '標記中…' : action.label }}
          </button>
        </div>
        <div class="bulk-actions secondary">
          <button
            v-for="action in UNDO_ACTIONS"
            :key="action.key"
            type="button"
            class="btn-outline"
            :disabled="!selectedOrders.length || busy"
            @click="markSelected(action)"
          >
            {{ working === action.key ? '標記中…' : action.label }}
          </button>
          <button
            type="button"
            class="btn-outline"
            :disabled="!selectedOrders.length || busy"
            @click="printClassReceipts"
          >
            列印班級收據
          </button>
          <button
            type="button"
            class="btn-outline"
            :disabled="busy"
            @click="close"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { schools, schoolFields } from 'shared/catalog'
import { useToastStore } from 'src/stores/toast'
import { bySeat, groupOptions, matchesBulkFilter, orderGroup, ordersToChange } from 'src/utils/bulkStatus'
import { countItems } from 'src/utils/orders'
import { buildClassReceiptsHtml, printHtml } from 'src/utils/receipts'

const props = defineProps({
  // Every order loaded on the admin page.
  orders: { type: Array, required: true },
  // School picked on the admin page, used as the starting filter.
  school: { type: String, default: 'all' },
  // async (orderIds, field, value): useAdminOrders().setStatusMany
  mark: { type: Function, required: true }
})

const emit = defineEmits(['close'])
const toast = useToastStore()

const PAYMENT_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'unpaid', label: '未付款' },
  { value: 'paid', label: '已付款' }
]

const DELIVERY_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'undelivered', label: '未交貨' },
  { value: 'delivered', label: '已交貨' }
]

const PRIMARY_ACTIONS = [
  { key: 'paid:true', field: 'paid', value: true, label: '標記已付款', status: '已付款' },
  { key: 'delivered:true', field: 'delivered', value: true, label: '標記已交貨', status: '已交貨' }
]

const UNDO_ACTIONS = [
  { key: 'paid:false', field: 'paid', value: false, label: '標記未付款', status: '未付款' },
  { key: 'delivered:false', field: 'delivered', value: false, label: '標記未交貨', status: '未交貨' }
]

const filter = reactive({ school: props.school, group: 'all', payment: 'all', delivery: 'all' })

const schoolOrders = computed(() =>
  props.orders.filter((order) => matchesBulkFilter(order, { school: filter.school }))
)

// Classes (students) or offices (teachers) of the chosen school; a class
// number means nothing across schools, so none are offered for 全部學校.
const groups = computed(() => (filter.school === 'all' ? [] : groupOptions(schoolOrders.value)))
const groupLabel = computed(() => (schoolFields(filter.school).needsOffice ? '辦公室' : '班級'))

const visibleOrders = computed(() =>
  props.orders.filter((order) => matchesBulkFilter(order, filter)).sort(bySeat)
)

watch(() => filter.school, () => {
  filter.group = 'all'
})

// Picking a school, class or status selects every order it shows; untick
// the ones not being marked. Orders that leave the list (marked 已付款 while
// showing 未付款) drop out of the selection.
const selectedIds = ref(new Set())

function selectAllVisible() {
  selectedIds.value = new Set(visibleOrders.value.map((order) => order.id))
}

watch(() => [filter.school, filter.group, filter.payment, filter.delivery], selectAllVisible, { immediate: true })

const selectedOrders = computed(() => visibleOrders.value.filter((order) => selectedIds.value.has(order.id)))
const allSelected = computed(() => visibleOrders.value.length > 0 && selectedOrders.value.length === visibleOrders.value.length)
const someSelected = computed(() => selectedOrders.value.length > 0 && !allSelected.value)

function sumTotals(list) {
  return list.reduce((sum, order) => sum + Number(order.finalTotal || 0), 0)
}

const selectedTotal = computed(() => sumTotals(selectedOrders.value))
const unpaidTotal = computed(() => sumTotals(selectedOrders.value.filter((order) => order.paid !== true)))
const selectedItems = computed(() =>
  selectedOrders.value.reduce((sum, order) => sum + countItems(order.items), 0)
)

function toggle(orderId, checked) {
  const next = new Set(selectedIds.value)
  if (checked) next.add(orderId)
  else next.delete(orderId)
  selectedIds.value = next
}

function toggleAll(checked) {
  if (checked) selectAllVisible()
  else selectedIds.value = new Set()
}

// Seat number within a class; with every class listed, the class comes first.
function seatLabel(order) {
  const group = filter.group === 'all' ? orderGroup(order) : ''
  return [group, order.number].filter(Boolean).join('-')
}

function itemsLabel(order) {
  return (order.items || []).map((item) => `${item.name} ×${item.quantity}`).join('、')
}

// e.g. 建國中學 班級 123
const scopeLabel = computed(() =>
  [
    filter.school === 'all' ? '全部學校' : filter.school,
    filter.group === 'all' ? '' : `${groupLabel.value} ${filter.group}`
  ].filter(Boolean).join(' ')
)

const working = ref(null)
const busy = computed(() => working.value !== null)

async function markSelected(action) {
  if (busy.value) return
  const targets = ordersToChange(selectedOrders.value, action.field, action.value)
  if (!targets.length) {
    toast.show(`選取的訂單都已是${action.status}`)
    return
  }

  const skipped = selectedOrders.value.length - targets.length
  const lines = [`確定要將「${scopeLabel.value}」選取的 ${targets.length} 筆訂單標記為${action.status}嗎？`]
  if (skipped) lines.push(`另外 ${skipped} 筆已是${action.status}，不會變更。`)
  if (action.field === 'paid' && action.value) lines.push(`應收金額：NT$ ${sumTotals(targets)}`)
  if (!window.confirm(lines.join('\n'))) return

  working.value = action.key
  try {
    await props.mark(targets.map((order) => order.id), action.field, action.value)
    toast.show(`已將 ${targets.length} 筆訂單標記為${action.status}`)
  } catch (error) {
    console.error('Bulk status update failed:', error)
    // An order the buyer cancelled after this page loaded fails its whole
    // batch; the rules see no order and deny it (permission-denied).
    toast.show(['permission-denied', 'not-found'].includes(error?.code)
      ? '標記失敗：可能有訂單已被取消或刪除，請重新整理頁面後再試'
      : `標記失敗：${error?.message || error}`, 6000)
  } finally {
    working.value = null
  }
}

function printClassReceipts() {
  const html = buildClassReceiptsHtml(selectedOrders.value)
  if (!html) {
    toast.show('選取的訂單沒有填班級，無法產生班級收據')
    return
  }
  try {
    if (!printHtml(html)) toast.show('無法開啟列印視窗，請允許此網站開啟彈出式視窗後再試一次')
  } catch (error) {
    console.error('Class receipt generation failed:', error)
    toast.show('班級收據產生失敗，請再試一次')
  }
}

function close() {
  if (!busy.value) emit('close')
}
</script>

<style scoped>
@import 'src/css/adminpage.scss';
</style>
