// MCP 唯讀連線: the Cloud Functions behind it.
//   mcp                 the MCP server and its OAuth endpoints, one HTTPS
//                       function (2nd gen, so its run.app address serves
//                       every path, /.well-known included). Runs as the
//                       read-only MCP_SERVICE_ACCOUNT: Firestore, Auth and
//                       Logging viewer roles only, so nothing it does can
//                       write (functions/README.md, MCP).
//   mcpAuthorization    the callable the site's /admin/mcp/authorize page
//                       uses when a super admin approves or denies a
//                       client; runs as the default account but writes
//                       nothing
// Super admins (系統管理員) only, checked on every request.
import { onRequest } from 'firebase-functions/v2/https'
import { defineString } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { getApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

import { SITE_URL } from '../../shared/config.js'
import { HttpsError, assertRole, db, getRole, inTaiwan } from '../common.js'
import {
  MCP_PATH, approveRequest, authorizationServerMetadata, denyRequest, describeRequest, exchangeToken,
  protectedResourceMetadata, readAccessToken, readRequest, registerClient, startAuthorization
} from './oauth.js'
import { handleBody } from './rpc.js'
import { SIGNING_SECRET, signingKey } from './tokens.js'

const REGION = 'asia-east1'
const MCP_ROLES = ['super_admin']

// The service account the mcp function runs as, given only viewer roles so
// it cannot write (README, MCP). Its full email: the CLI completes a "name@"
// shorthand for the function, but not when it grants the account access to
// the function's secret, which then fails the deploy. It must exist before
// the functions are deployed. Override in functions/.env.
export const MCP_SERVICE_ACCOUNT = defineString('MCP_SERVICE_ACCOUNT', {
  default: 'mcp-readonly@cksc-merchandis.iam.gserviceaccount.com'
})

// The address MCP clients are given for the mcp function, e.g. a custom
// domain in front of it; empty = the address each request came to (its
// run.app URL)
export const MCP_PUBLIC_URL = defineString('MCP_PUBLIC_URL', { default: '' })

/* ---------- who may read ---------- */

// A super admin whose grant (approved at grantedAt, ms) was not revoked on
// /admin/mcp since
export async function accountAllowed(uid, grantedAt) {
  if (typeof uid !== 'string' || !uid) return false
  const [role, access] = await Promise.all([getRole(uid), db.doc(`mcpAccess/${uid}`).get()])
  if (!MCP_ROLES.includes(role)) return false
  const revokedBefore = access.data()?.revokedBefore?.toMillis?.() || 0
  return Number(grantedAt) > revokedBefore
}

/* ---------- what the tools read with ---------- */

function projectId() {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT
  if (process.env.GOOGLE_CLOUD_PROJECT) return process.env.GOOGLE_CLOUD_PROJECT
  try {
    return JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId
  } catch {
    return undefined
  }
}

const toolContext = () => ({
  db,
  auth: getAuth(),
  // the service account's own token, for Cloud Logging
  googleToken: async () => (await getApp().options.credential.getAccessToken()).access_token,
  projectId: projectId()
})

/* ---------- HTTP ---------- */

// The address clients reach this function at: MCP_PUBLIC_URL when set (a
// custom domain), else the host the request came to (its run.app address)
function baseUrl(req) {
  const fixed = MCP_PUBLIC_URL.value().replace(/\/+$/, '')
  if (fixed) return fixed
  const host = req.get('x-forwarded-host') || req.get('host')
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
  return `${local ? 'http' : 'https'}://${host}`
}

function cors(res) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID')
  res.set('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id')
  res.set('Access-Control-Max-Age', '86400')
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

function errorPage(res, status, message) {
  res.status(status).type('html').send(
    '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>無法連線</title><body style="font-family:system-ui,sans-serif;max-width:36em;margin:15vh auto;padding:0 16px;line-height:1.8">' +
    `<h1 style="font-size:1.4em">無法連線到建中校慶紀念品系統</h1><p>${escapeHtml(message)}</p></body></html>`
  )
}

const preview = (value) => {
  const text = JSON.stringify(value)
  return text.length > 1000 ? `${text.slice(0, 1000)}…` : text
}

async function serveMcp(req, res, base, key) {
  if (req.method === 'GET' || req.method === 'DELETE') {
    // no SSE stream and no sessions: every answer comes with its POST
    res.set('Allow', 'POST').status(405).json({ error: 'method_not_allowed' })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const challenge = `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource${MCP_PATH}", scope="read"`
  const bearer = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '')?.[1]?.trim()
  if (!bearer) {
    res.set('WWW-Authenticate', challenge).status(401).json({ error: 'invalid_token', error_description: '請先授權' })
    return
  }
  const grant = readAccessToken(bearer, key)
  if (!grant || !(await accountAllowed(grant.sub, grant.at))) {
    res.set('WWW-Authenticate', `${challenge}, error="invalid_token"`)
      .status(401).json({ error: 'invalid_token', error_description: '授權已過期、被撤銷，或這個帳號已不是系統管理員' })
    return
  }

  const ctx = toolContext()
  const { status, body } = await handleBody(req.body, ctx, {
    onToolCall: ({ tool, args, ms, ok, error }) => {
      // the audit trail: who read what, in Cloud Logging
      const entry = { mcp: 'tool', uid: grant.sub, tool, args: preview(args), ms, ok }
      if (ok) logger.info('[mcp] tool call', entry)
      else logger.warn('[mcp] tool call failed', { ...entry, error: error?.message || String(error) })
    }
  })
  if (body === null) res.status(status).end()
  else res.status(status).json(body)
}

export async function handle(req, res) {
  cors(res)
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  const base = baseUrl(req)
  const path = req.path.replace(/\/+$/, '') || '/'
  let key
  try {
    key = signingKey()
  } catch (error) {
    logger.error('[mcp] signing key missing', error)
    res.status(503).json({ error: 'temporarily_unavailable', error_description: 'MCP_SIGNING_KEY is not set' })
    return
  }

  try {
    if (path.startsWith('/.well-known/oauth-protected-resource')) {
      res.json(protectedResourceMetadata(base))
    } else if (path.startsWith('/.well-known/oauth-authorization-server') || path.startsWith('/.well-known/openid-configuration')) {
      res.json(authorizationServerMetadata(base))
    } else if (path === '/register') {
      if (req.method !== 'POST') return void res.status(405).end()
      const { status, body } = registerClient(req.body, key)
      logger.info('[mcp] client registered', { status, client: body.client_name, redirects: body.redirect_uris })
      res.status(status).json(body)
    } else if (path === '/authorize') {
      const result = startAuthorization(req.query, key, SITE_URL)
      if (result.redirect) res.redirect(302, result.redirect)
      else errorPage(res, result.status, result.message)
    } else if (path === '/token') {
      if (req.method !== 'POST') return void res.status(405).end()
      const { status, body } = await exchangeToken(req.body, req.get('authorization'), key, { accountAllowed })
      res.set('Cache-Control', 'no-store').status(status).json(body)
    } else if (path === MCP_PATH) {
      await serveMcp(req, res, base, key)
    } else if (path === '/') {
      res.type('text').send(`建中校慶紀念品系統唯讀 MCP 伺服器。在 AI 工具裡加入這個網址：${base}${MCP_PATH}`)
    } else {
      res.status(404).json({ error: 'not_found' })
    }
  } catch (error) {
    logger.error('[mcp] request failed', { path, error: error?.message || String(error) })
    if (!res.headersSent) res.status(500).json({ error: 'server_error' })
  }
}

export const mcp = onRequest({
  region: REGION,
  serviceAccount: MCP_SERVICE_ACCOUNT,
  secrets: [SIGNING_SECRET],
  invoker: 'public',
  memory: '512MiB',
  timeoutSeconds: 300,
  concurrency: 20,
  maxInstances: 3
}, handle)

/* ---------- the site's approval page ---------- */

export const mcpAuthorization = inTaiwan({ secrets: [SIGNING_SECRET] })
  .https.onCall(async (data, context) => {
    await assertRole(context, MCP_ROLES)
    const key = signingKey()
    const payload = readRequest(data?.request, key)
    if (!payload) {
      throw new HttpsError('failed-precondition', '這個授權連結已失效（超過 15 分鐘或不完整），請回到 AI 工具重新連線')
    }

    switch (data?.action) {
      case 'describe':
        return describeRequest(payload)
      case 'deny':
        return { redirectUri: denyRequest(payload) }
      case 'approve':
        logger.info('[mcp] client approved', { uid: context.auth.uid, client: payload.n, redirect: payload.r })
        return { redirectUri: approveRequest(payload, context.auth.uid, key) }
      default:
        throw new HttpsError('invalid-argument', 'action 必須是 describe、approve 或 deny')
    }
  })
