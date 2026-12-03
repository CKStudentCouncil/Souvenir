<template>
  <div class="admin-page mcp-authorize">
    <div class="page-heading">
      <p class="eyebrow">AI 資料連線</p>
      <h1>授權 AI 工具</h1>
      <p class="panel-copy">有個 AI 工具想用你的帳號連線到建中校慶紀念品系統。允許後，它就能讀取系統裡的資料來回答你的問題</p>
    </div>

    <div v-if="state === 'loading'" class="panel" role="status">
      <p class="panel-copy">載入中…</p>
    </div>

    <div v-else-if="state === 'error'" class="panel" role="alert">
      <h2>{{ errorTitle }}</h2>
      <p class="panel-copy">{{ errorText }}</p>
      <div class="actions">
        <button v-if="errorCode === 'denied'" type="button" class="btn" @click="switchAccount">換帳號登入</button>
        <button v-else-if="canRetry" type="button" class="btn" @click="load">重新載入</button>
      </div>
    </div>

    <div v-else-if="state === 'leaving'" class="panel" role="status">
      <h2>{{ approved ? '已授權' : '已拒絕' }}</h2>
      <p class="panel-copy">正在回到 AI 工具…如果沒有自動跳轉，可以關閉這個分頁</p>
    </div>

    <section v-else class="panel consent" aria-labelledby="consent-title">
      <h2 id="consent-title">「{{ request.clientName }}」想讀取建中校慶紀念品系統的資料</h2>

      <dl class="consent-list">
        <div>
          <dt>能讀取</dt>
          <dd>系統裡的全部資料：訂單與買家個資、攤位銷售、往年銷售、問卷、幹部帳號、寄信紀錄、後端紀錄</dd>
        </div>
        <div>
          <dt>不能修改</dt>
          <dd>只能讀，不能新增、修改或刪除任何東西</dd>
        </div>
        <div>
          <dt>你的帳號</dt>
          <dd><span class="mono">{{ auth.user?.email }}</span><span class="sub">每次讀取都會記錄是由這個帳號授權</span></dd>
        </div>
        <div>
          <dt>有效期限</dt>
          <dd>持續使用時自動延長，最長 90 天；隨時可在「AI 資料連線」頁撤銷</dd>
        </div>
        <div>
          <dt>授權後前往</dt>
          <dd class="mono">{{ request.redirectTo }}</dd>
        </div>
      </dl>

      <p class="warning">
        讀到的資料會傳給這個 AI 工具的服務商。只在你信任的工具和裝置上授權；如果你沒有在 AI 工具裡要求連線，請按「拒絕」
      </p>

      <p v-if="answerError" class="error" role="alert">{{ answerError }}</p>

      <div class="actions">
        <button type="button" class="btn" :disabled="!!answering" @click="answer(true)">
          {{ answering === 'approve' ? '授權中…' : '允許讀取' }}
        </button>
        <button type="button" class="btn-outline" :disabled="!!answering" @click="answer(false)">
          {{ answering === 'deny' ? '處理中…' : '拒絕' }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from 'src/stores/auth'
import { answerMcpRequest, describeMcpRequest } from 'src/services/mcpService'

// MCP 唯讀連線: an AI tool's sign-in (functions/lib/mcp/oauth.js) lands
// here with a signed request; a super admin approves or denies it and the
// browser goes back to the tool. Signed-out visitors are sent to the login
// page first by the router (the /admin routes need a staff login).
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const requestToken = String(route.query.request || '')

// loading | error | ready | leaving
const state = ref('loading')
const errorCode = ref('')
const errorMessage = ref('')
const request = ref(null)
const answering = ref('')
const answerError = ref('')
const approved = ref(false)

const canRetry = computed(() => !['denied', 'expired', 'missing'].includes(errorCode.value))
const errorTitle = computed(() => ({
  denied: '這個帳號不能授權',
  expired: '這個授權連結已失效',
  missing: '連結不完整'
})[errorCode.value] || '目前無法載入')
const errorText = computed(() => ({
  denied: `只有系統管理員能讓 AI 工具讀取資料。你現在登入的是 ${auth.user?.email || '這個帳號'}；如果用錯帳號，請換帳號登入，授權連結會保留`,
  expired: errorMessage.value || '請回到 AI 工具重新連線',
  missing: '請回到 AI 工具重新連線，不要手動複製這個網址'
})[errorCode.value] || '連線可能暫時中斷，請重試')

function fail(error) {
  console.error('MCP authorization error:', error)
  const code = error?.code
  errorCode.value = code === 'functions/permission-denied' ? 'denied' : code === 'functions/failed-precondition' ? 'expired' : ''
  errorMessage.value = error?.message || ''
  state.value = 'error'
}

async function load() {
  if (!requestToken) {
    errorCode.value = 'missing'
    state.value = 'error'
    return
  }
  if (!auth.isSuperAdmin) {
    errorCode.value = 'denied'
    state.value = 'error'
    return
  }
  state.value = 'loading'
  try {
    request.value = await describeMcpRequest(requestToken)
    state.value = 'ready'
  } catch (error) {
    fail(error)
  }
}

async function answer(approve) {
  if (answering.value) return
  answering.value = approve ? 'approve' : 'deny'
  answerError.value = ''
  try {
    const target = await answerMcpRequest(requestToken, approve)
    approved.value = approve
    state.value = 'leaving'
    window.location.assign(target)
  } catch (error) {
    if (error?.code === 'functions/permission-denied' || error?.code === 'functions/failed-precondition') fail(error)
    else answerError.value = '處理失敗，請稍後再試'
  } finally {
    answering.value = ''
  }
}

// Back to this page after signing in with another account
async function switchAccount() {
  await auth.signOut()
  router.replace({ name: 'admin-login', query: { redirect: route.fullPath } })
}

onMounted(load)
</script>

<style scoped>
@import 'src/css/adminpage.scss';

.mcp-authorize {
  max-width: 720px;
}

.consent h2 {
  overflow-wrap: anywhere;
}

.consent-list {
  margin: 0 0 20px;
  border-top: 1px solid #e5e5e7;
}

.consent-list > div {
  display: grid;
  grid-template-columns: 7em minmax(0, 1fr);
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid #e5e5e7;
}

.consent-list dt {
  color: #6e6e73;
  font-size: .85rem;
  font-weight: 600;
}

.consent-list dd {
  margin: 0;
  font-size: .95rem;
  line-height: 1.7;
}

.consent-list .sub {
  display: block;
  color: #6e6e73;
  font-size: .82rem;
}

.warning {
  margin: 0 0 20px;
  padding: 12px 14px;
  border-radius: 12px;
  background: #fff4e5;
  color: #6b4100;
  font-size: .88rem;
  line-height: 1.7;
}

.error {
  margin: 0 0 16px;
  color: #d32f2f;
  font-size: .9rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
}

.consent .actions {
  margin-top: 0;
}

@media (max-width: 480px) {
  .consent-list > div {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }

  .actions > button {
    flex: 1 1 100%;
  }
}
</style>
