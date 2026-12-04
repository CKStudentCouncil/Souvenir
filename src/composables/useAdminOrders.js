import { ref, computed, watch } from 'vue'
import { debounce } from 'src/utils/debounce'
import { calculateStatistics, calculateDeliveryStats, exportOrdersToExcel } from 'src/utils/excel'
import { useAuthStore } from 'src/stores/auth'
import { useToastStore } from 'src/stores/toast'
import { deleteOrderById, fetchAllOrders, statusMessage, updateOrderStatus, updateOrdersStatus } from 'src/services/orderService'
import { matchesBulkFilter } from 'src/utils/bulkStatus'
import { orderListLabel } from 'src/utils/orders'

// Options of the 付款狀態 bar on the admin page.
export const PAYMENT_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'unpaid', label: '未付款' },
  { value: 'paid', label: '已付款' }
]

// Tabs of the admin order list, by pickup status.
export const DELIVERY_TABS = [
  { value: 'all', label: '全部訂單' },
  { value: 'undelivered', label: '未交貨' },
  { value: 'delivered', label: '已交貨' }
]

// Order list, filters, statistics and actions for the admin page.
export function useAdminOrders() {
  const auth = useAuthStore()
  const toast = useToastStore()

  const orders = ref([])
  const loading = ref(true)
  // 'all' | 'undelivered' | 'delivered' (DELIVERY_TABS)
  const activeTab = ref('all')
  // 'all' | 'unpaid' | 'paid' (PAYMENT_FILTERS)
  const paymentFilter = ref('all')
  const selectedSchool = ref('all')
  const customerSearchInput = ref('')
  const customerSearch = ref('')

  watch(customerSearchInput, debounce((value) => {
    customerSearch.value = value.trim().toLowerCase()
  }, 300))

  function matchesSearch(order) {
    const q = customerSearch.value
    if (!q) return true
    return [order.customerName, order.customerEmail, order.customerPhone]
      .some((value) => String(value || '').toLowerCase().includes(q))
  }

  // School filter only (class receipts must list every order of a class).
  const schoolOrders = computed(() =>
    selectedSchool.value === 'all'
      ? orders.value
      : orders.value.filter((order) => order.school === selectedSchool.value)
  )
  // School filter + customer search.
  const filteredOrders = computed(() => schoolOrders.value.filter(matchesSearch))

  // The tab and the 付款狀態 bar narrow that down for the list, statistics
  // and Excel. Each tab and bar option counts the orders it would show
  // with the other one left as it is.
  function countFiltered(filter) {
    return filteredOrders.value.filter((order) => matchesBulkFilter(order, filter)).length
  }
  const tabCounts = computed(() => Object.fromEntries(
    DELIVERY_TABS.map(({ value }) => [value, countFiltered({ payment: paymentFilter.value, delivery: value })])
  ))
  const paymentCounts = computed(() => Object.fromEntries(
    PAYMENT_FILTERS.map(({ value }) => [value, countFiltered({ payment: value, delivery: activeTab.value })])
  ))
  const currentOrders = computed(() => filteredOrders.value.filter((order) =>
    matchesBulkFilter(order, { payment: paymentFilter.value, delivery: activeTab.value })
  ))
  // e.g. '未付款、未交貨'; '' when nothing narrows the list.
  const listLabel = computed(() => orderListLabel({ payment: paymentFilter.value, delivery: activeTab.value }))
  const currentStats = computed(() => calculateStatistics(currentOrders.value))
  const deliveryStats = computed(() => calculateDeliveryStats(currentOrders.value))

  async function fetchOrders() {
    loading.value = true
    try {
      orders.value = await fetchAllOrders()
    } catch (err) {
      console.error(err)
      toast.show('獲取訂單失敗')
    } finally {
      loading.value = false
    }
  }

  function staff() {
    return { uid: auth.user?.uid, name: auth.displayName }
  }

  function patchOrders(orderIds, patch) {
    const ids = new Set(orderIds)
    orders.value = orders.value.map((order) =>
      ids.has(order.id) ? { ...order, ...patch } : order
    )
  }

  // field: 'delivered' | 'paid'
  async function setStatus(orderId, field, value) {
    try {
      const patch = await updateOrderStatus(orderId, field, value, staff())
      patchOrders([orderId], patch)
      toast.show(statusMessage(field, value))
    } catch (err) {
      toast.show('更新失敗：' + err.message)
    }
  }

  // setStatus() for many orders (批次標記). Throws if a batch fails; the
  // list already shows the batches saved before it.
  async function setStatusMany(orderIds, field, value) {
    await updateOrdersStatus(orderIds, field, value, staff(), patchOrders)
  }

  async function deleteOrder(orderId) {
    try {
      await deleteOrderById(orderId)
      orders.value = orders.value.filter((order) => order.id !== orderId)
      toast.show('訂單已刪除')
    } catch {
      toast.show('刪除失敗')
    }
  }

  function exportToExcel() {
    exportOrdersToExcel(currentOrders.value, {
      payment: paymentFilter.value,
      delivery: activeTab.value,
      school: selectedSchool.value
    })
    toast.show('Excel 已匯出')
  }

  return {
    orders,
    loading,
    activeTab,
    paymentFilter,
    selectedSchool,
    customerSearchInput,
    schoolOrders,
    tabCounts,
    paymentCounts,
    currentOrders,
    listLabel,
    currentStats,
    deliveryStats,
    fetchOrders,
    setStatus,
    setStatusMany,
    deleteOrder,
    exportToExcel
  }
}
