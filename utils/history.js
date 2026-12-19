var STORAGE_KEY = 'calc_history'
var MAX_HISTORY = 50
var SCHEMA_VERSION = 2

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function clone(value) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch (e) {
    return {}
  }
}

function countCart(cart) {
  var count = 0
  if (!isPlainObject(cart)) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && Number(cart[id]) > 0) count++
  }
  return count
}

function normalizeSnapshotItems(items) {
  if (!Array.isArray(items)) return null
  return items.filter(function (item) {
    return isPlainObject(item) && typeof item.id === 'string' && item.id
  }).map(function (item) {
    return {
      id: item.id,
      name: typeof item.name === 'string' ? item.name : '',
      spec: typeof item.spec === 'string' ? item.spec : '',
      unit: typeof item.unit === 'string' ? item.unit : '',
      source: typeof item.source === 'string' ? item.source : '',
      price: Number.isFinite(Number(item.price)) ? Number(item.price) : 0,
      effectivePrice: Number.isFinite(Number(item.effectivePrice)) ? Number(item.effectivePrice) : 0,
      quantity: Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 0,
      subtotal: Number.isFinite(Number(item.subtotal)) ? Number(item.subtotal) : 0
    }
  })
}

function normalizeRecord(record) {
  if (!isPlainObject(record) || !record.id) return null
  var cart = isPlainObject(record.cart) ? clone(record.cart) : {}
  var customPrices = isPlainObject(record.customPrices) ? clone(record.customPrices) : {}
  var items = Array.isArray(record.items) ? normalizeSnapshotItems(record.items) : null
  if (items && items.length === 0 && countCart(cart) > 0) items = null
  return {
    schemaVersion: Number(record.schemaVersion) || 1,
    id: String(record.id),
    time: typeof record.time === 'string' ? record.time : '',
    cart: cart,
    total: Number.isFinite(Number(record.total)) ? Number(record.total) : 0,
    report: typeof record.report === 'string' ? record.report : '',
    itemCount: Number.isFinite(Number(record.itemCount)) ? Number(record.itemCount) : countCart(cart),
    customPrices: customPrices,
    items: items
  }
}

function normalizeList(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeRecord).filter(function (record) {
    return !!record
  }).slice(0, MAX_HISTORY)
}

function readList() {
  try {
    return { ok: true, list: normalizeList(wx.getStorageSync(STORAGE_KEY)) }
  } catch (e) {
    return { ok: false, list: [] }
  }
}

function saveHistory(cart, total, report, customPrices, items) {
  var read = readList()
  if (!read.ok) return false
  var list = read.list
  var now = new Date()
  var timeStr = now.getFullYear() + '-' +
    pad(now.getMonth() + 1) + '-' +
    pad(now.getDate()) + ' ' +
    pad(now.getHours()) + ':' +
    pad(now.getMinutes())
  var safeCart = isPlainObject(cart) ? clone(cart) : {}

  // 去重：最新记录 report 相同时跳过
  if (list.length > 0 && list[0].report === report) {
    if (Array.isArray(items)) {
      list[0].schemaVersion = SCHEMA_VERSION
      list[0].total = Number.isFinite(Number(total)) ? Number(total) : list[0].total
      list[0].itemCount = countCart(safeCart)
      list[0].customPrices = isPlainObject(customPrices) ? clone(customPrices) : {}
      list[0].items = normalizeSnapshotItems(items)
      try {
        wx.setStorageSync(STORAGE_KEY, list)
        return true
      } catch (e) {
        return false
      }
    }
    return true
  }

  list.unshift({
    schemaVersion: SCHEMA_VERSION,
    id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 8),
    time: timeStr,
    cart: safeCart,
    total: Number.isFinite(Number(total)) ? Number(total) : 0,
    report: typeof report === 'string' ? report : '',
    itemCount: countCart(safeCart),
    customPrices: isPlainObject(customPrices) ? clone(customPrices) : {},
    items: normalizeSnapshotItems(items)
  })

  if (list.length > MAX_HISTORY) {
    list = list.slice(0, MAX_HISTORY)
  }

  try {
    wx.setStorageSync(STORAGE_KEY, list)
    return true
  } catch (e) {
    return false
  }
}

function getHistory() {
  return readList().list
}

function deleteHistory(id) {
  var read = readList()
  if (!read.ok) return { ok: false, list: [] }
  var list = read.list.filter(function (item) { return item.id !== id })
  try {
    wx.setStorageSync(STORAGE_KEY, list)
    return { ok: true, list: list }
  } catch (e) {
    return { ok: false, list: read.list }
  }
}

function clearHistory() {
  try {
    wx.setStorageSync(STORAGE_KEY, [])
    return true
  } catch (e) {
    return false
  }
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  saveHistory: saveHistory,
  getHistory: getHistory,
  deleteHistory: deleteHistory,
  clearHistory: clearHistory
}
