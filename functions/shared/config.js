// Settings shared by the web app and the Cloud Functions.

// Before this time only staff can open the shop pages or place orders.
export const SHOP_OPEN_AT = new Date('2026-10-22T00:00:00+08:00')
export const SHOP_CLOSE_AT = new Date('2026-10-29T23:59:59+08:00')

export function isShopOpen(now = new Date()) {
  return now >= SHOP_OPEN_AT && now < SHOP_CLOSE_AT
}

export function isSaleEnded(now = new Date()) {
  return now >= SHOP_CLOSE_AT
}

export const SITE_URL = 'https://souvenir.cksc.tw'

// MCP 唯讀連線 (functions/lib/mcp): the deployed mcp function's run.app
// address with /mcp on the end, e.g. https://mcp-xxxxxxxxxx-de.a.run.app/mcp
// (functions/README.md, MCP). Shown on /admin/mcp for super admins to paste
// into their AI tool; empty until the function is deployed.
export const MCP_SERVER_URL = 'https://mcp-3dhk53eoua-de.a.run.app/mcp'

// Staff roles, stored in users/{uid}.role.
export const ROLE_LABELS = {
  super_admin: '系統管理員',
  admin: '建班幹部',
  manager: '友校幹部'
}

export const STAFF_ROLES = ['manager', 'admin', 'super_admin']
export const ADMIN_ROLES = ['admin', 'super_admin']
