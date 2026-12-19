var STORAGE_KEY = 'usage_count'

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function recordUsage(itemId) {
  try {
    var raw = wx.getStorageSync(STORAGE_KEY)
    var counts = isPlainObject(raw) ? Object.assign({}, raw) : {}
    var current = Number(counts[itemId])
    counts[itemId] = (isFinite(current) && current >= 0 ? current : 0) + 1
    wx.setStorageSync(STORAGE_KEY, counts)
    return true
  } catch (e) {
    return false
  }
}

function getUsageCounts() {
  try {
    var raw = wx.getStorageSync(STORAGE_KEY)
    if (!isPlainObject(raw)) return {}
    var counts = {}
    for (var id in raw) {
      if (!raw.hasOwnProperty(id)) continue
      var value = Number(raw[id])
      if (isFinite(value) && value >= 0) counts[id] = value
    }
    return counts
  } catch (e) {
    return {}
  }
}

function sortByUsage(items) {
  if (!items || !Array.isArray(items)) return []
  var counts = getUsageCounts()
  return items.slice().sort(function (a, b) {
    var countA = counts[a.id] || 0
    var countB = counts[b.id] || 0
    if (countB !== countA) return countB - countA
    return 0 // 频次相同时保持原顺序
  })
}

module.exports = {
  recordUsage: recordUsage,
  getUsageCounts: getUsageCounts,
  sortByUsage: sortByUsage
}
