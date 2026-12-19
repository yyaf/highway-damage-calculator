var history = require('../../utils/history.js')
var calc = require('../../utils/calculator.js')

var priceMap = calc.buildPriceMap()

function countCart(cart) {
  var count = 0
  if (!cart || typeof cart !== 'object' || Array.isArray(cart)) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && priceMap[id] && calc.parseQuantity(cart[id], { clamp: true }) > 0) count++
  }
  return count
}

var _pageDef = {
  data: {
    historyList: [],
    version: 'v1.0.8',
    author: '岳亚峰',
    showFeatures: false,
    detailVisible: false,
    detailTime: '',
    detailItems: [],
    detailTotal: 0,
    detailReport: '',
    detailNotice: '',
    detailHasSnapshot: false,
    detailCart: {},
    detailCustomPrices: {}
  },

  onShow: function () {
    this.loadHistory()
    var cartCount = 0
    try {
      cartCount = countCart(wx.getStorageSync('current_cart'))
    } catch (e) {}
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2, cartCount: cartCount })
    }
  },

  loadHistory: function () {
    var list = history.getHistory()
    list = list.map(function (item) {
      return {
        id: item.id,
        time: item.time,
        total: item.total,
        itemCount: item.itemCount
      }
    })
    this.setData({ historyList: list })
  },

  // 点击历史记录先查看详情，避免直接覆盖当前购物车
  onViewHistory: function (e) {
    var id = e.currentTarget.dataset.id
    var list = history.getHistory()
    var record = list.find(function (item) { return item.id === id })
    if (!record) return

    var cart = record.cart || {}
    var customPrices = record.customPrices || {}
    var detailItems = []
    var detailTotal = Number.isFinite(record.total) ? record.total : calc.getTotal(cart, priceMap, customPrices)
    var detailReport = record.report || calc.formatReport(cart, priceMap, customPrices)
    var detailNotice = ''
    var hasSnapshot = Array.isArray(record.items)

    if (hasSnapshot) {
      detailItems = record.items.map(function (item) {
        return Object.assign({}, item, { sourceLabel: calc.sourceLabel(item.source) })
      })
      var changedPriceCount = 0
      record.items.forEach(function (item) {
        var currentItem = priceMap[item.id]
        if (!currentItem) return
        var customPrice = calc.parsePrice(customPrices[item.id])
        var currentEffective = customPrice > 0 ? customPrice : calc.roundMoney(currentItem.price || 0)
        if (currentEffective !== item.effectivePrice) changedPriceCount++
      })
      if (changedPriceCount > 0) {
        detailNotice = '部分项目当前标准价格已变化（' + changedPriceCount + ' 项），恢复时将按当前标准重新计算。'
      }
    } else {
      detailItems = calc.getDetail(cart, priceMap, customPrices).map(function (item) {
        return Object.assign({}, item, { sourceLabel: calc.sourceLabel(item.source) })
      })
      var missingCount = 0
      for (var cartId in cart) {
        if (!cart.hasOwnProperty(cartId)) continue
        var qty = calc.parseQuantity(cart[cartId], { clamp: true })
        if (!(qty > 0)) continue
        if (!priceMap[cartId]) {
          missingCount++
          detailItems.push({
            id: cartId,
            name: '旧版本项目（' + cartId + '）',
            spec: '',
            unit: '',
            source: '',
            sourceLabel: '',
            effectivePrice: 0,
            quantity: qty,
            subtotal: 0,
            legacyMissing: true
          })
        }
      }
      detailNotice = '旧记录未保存项目快照，明细按当前标准计算，合计与报告以历史记录为准。'
      if (missingCount > 0) {
        detailNotice += ' 该记录包含 ' + missingCount + ' 个旧版本项目，无法自动恢复。'
      }
      if (detailReport.indexOf('(单价¥') !== -1 && Object.keys(customPrices).length === 0) {
        detailNotice += ' 原记录包含自定义单价，但旧版本未保存对应单价。'
      }
    }

    this.setData({
      detailVisible: true,
      detailTime: record.time || '',
      detailItems: detailItems,
      detailTotal: detailTotal,
      detailReport: detailReport,
      detailNotice: detailNotice,
      detailHasSnapshot: hasSnapshot,
      detailCart: Object.assign({}, cart),
      detailCustomPrices: Object.assign({}, customPrices)
    })
  },

  onCloseHistoryDetail: function () {
    this.setData({ detailVisible: false })
  },

  onCopyHistoryDetail: function () {
    if (!this.data.detailReport) {
      wx.showToast({ title: '暂无可复制内容', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: this.data.detailReport,
      fail: function () {
        wx.showToast({ title: '复制失败', icon: 'error' })
      }
    })
  },

  onRestoreHistory: function () {
    var issues = this._getRestoreIssues()
    if (issues.missing.length > 0 || issues.invalid.length > 0 || issues.lostCustomPrices) {
      var message = []
      if (issues.missing.length > 0) {
        message.push('包含 ' + issues.missing.length + ' 个当前版本已不存在的旧项目')
      }
      if (issues.invalid.length > 0) {
        message.push('包含 ' + issues.invalid.length + ' 个数量无效的项目')
      }
      if (issues.lostCustomPrices) {
        message.push('原记录包含自定义单价，但旧版本未保存对应单价')
      }
      wx.showModal({
        title: '无法恢复历史清单',
        content: message.join('；') + '。请复制原报告后重新选择项目。',
        showCancel: false
      })
      return
    }

    if (issues.priceChanged) {
      var that = this
      wx.showModal({
        title: '标准价格已更新',
        content: '该历史记录中的部分项目当前标准价格已变化，恢复后将按当前标准重新计算。是否继续？',
        confirmText: '继续恢复',
        cancelText: '取消',
        success: function (res) {
          if (res.confirm) that._continueRestore()
        }
      })
      return
    }

    this._continueRestore()
  },

  _continueRestore: function () {
    var currentCart = {}
    try {
      currentCart = wx.getStorageSync('current_cart') || {}
    } catch (e) {}

    if (countCart(currentCart) > 0) {
      var that = this
      wx.showModal({
        title: '恢复历史清单',
        content: '当前计算清单将被覆盖，是否继续？',
        confirmText: '恢复',
        cancelText: '取消',
        success: function (res) {
          if (res.confirm) that._restoreHistory()
        }
      })
      return
    }
    this._restoreHistory()
  },

  _getRestoreIssues: function () {
    var cart = this.data.detailCart || {}
    var customPrices = this.data.detailCustomPrices || {}
    var missing = []
    var incomplete = []
    var invalid = []
    var hasStoredCustomPrice = false
    for (var priceId in customPrices) {
      if (customPrices.hasOwnProperty(priceId) && calc.parsePrice(customPrices[priceId]) > 0) {
        hasStoredCustomPrice = true
        break
      }
    }
    for (var id in cart) {
      if (!cart.hasOwnProperty(id)) continue
      var qty = calc.parseQuantity(cart[id], { clamp: true })
      if (qty === null) {
        invalid.push(id)
        continue
      }
      if (!(qty > 0)) continue
      var item = priceMap[id]
      if (!item) {
        missing.push(id)
        continue
      }
      var customPrice = calc.parsePrice(customPrices[id])
      if ((item.price || 0) <= 0 && !(customPrice > 0)) {
        incomplete.push(id)
      }
    }
    var reportHasCustomPrice = (this.data.detailReport || '').indexOf('(单价¥') !== -1
    var priceChanged = false
    if (this.data.detailHasSnapshot) {
      for (var i = 0; i < this.data.detailItems.length; i++) {
        var snapshotItem = this.data.detailItems[i]
        var currentItem = priceMap[snapshotItem.id]
        if (!currentItem || snapshotItem.legacyMissing) continue
        var currentCustom = calc.parsePrice(customPrices[snapshotItem.id])
        var currentEffective = currentCustom > 0 ? currentCustom : calc.roundMoney(currentItem.price || 0)
        if (currentEffective !== snapshotItem.effectivePrice) {
          priceChanged = true
          break
        }
      }
    }
    return {
      missing: missing,
      incomplete: incomplete,
      invalid: invalid,
      lostCustomPrices: reportHasCustomPrice && (incomplete.length > 0 || !hasStoredCustomPrice),
      priceChanged: priceChanged
    }
  },

  _restoreHistory: function () {
    var previousCart
    var previousPrices
    try {
      previousCart = wx.getStorageSync('current_cart') || {}
      previousPrices = wx.getStorageSync('custom_prices') || {}
    } catch (e) {}
    var nextCart = calc.sanitizeCart(this.data.detailCart, priceMap)
    var nextPrices = calc.sanitizeCustomPrices(this.data.detailCustomPrices, priceMap)
    try {
      wx.setStorageSync('current_cart', nextCart)
      wx.setStorageSync('custom_prices', nextPrices)
    } catch (e) {
      try {
        if (previousCart !== undefined) wx.setStorageSync('current_cart', previousCart)
        if (previousPrices !== undefined) wx.setStorageSync('custom_prices', previousPrices)
      } catch (rollbackError) {}
      wx.showToast({ title: '恢复失败', icon: 'none' })
      return
    }
    try { wx.setStorageSync('show_history_toast', 'restored') } catch (e) {}
    this.setData({ detailVisible: false })
    wx.switchTab({ url: '/pages/calculator/calculator' })
  },

  onToggleFeatures: function () {
    this.setData({ showFeatures: !this.data.showFeatures })
  },

  // 删除单条历史
  onDeleteHistory: function (e) {
    var id = e.currentTarget.dataset.id
    var that = this
    wx.showModal({
      title: '删除记录',
      content: '确定要删除这条记录吗？',
      success: function (res) {
        if (res.confirm) {
          var result = history.deleteHistory(id)
          if (!result.ok) {
            wx.showToast({ title: '删除失败', icon: 'none' })
            return
          }
          that.loadHistory()
        }
      }
    })
  },

  // 清空全部历史
  onClearHistory: function () {
    var that = this
    wx.showModal({
      title: '清空全部记录',
      content: '确定要清空所有计算历史记录吗？此操作不可恢复。',
      success: function (res) {
        if (res.confirm) {
          if (!history.clearHistory()) {
            wx.showToast({ title: '清空失败', icon: 'none' })
            return
          }
          that.loadHistory()
          wx.showToast({ title: '已清空', icon: 'none' })
        }
      }
    })
  },

  preventMove: function () {}
}

Page(_pageDef)
module.exports = { pageDef: _pageDef }
