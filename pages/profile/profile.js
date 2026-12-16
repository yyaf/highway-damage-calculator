var history = require('../../utils/history.js')
var calc = require('../../utils/calculator.js')

var priceMap = calc.buildPriceMap()

function countCart(cart) {
  var count = 0
  if (!cart) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && cart[id] > 0) count++
  }
  return count
}

var _pageDef = {
  data: {
    historyList: [],
    version: 'v1.0.7',
    author: '岳亚峰',
    showFeatures: false,
    detailVisible: false,
    detailTime: '',
    detailItems: [],
    detailTotal: 0,
    detailReport: '',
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
    var detailItems = calc.getDetail(cart, priceMap, customPrices).map(function (item) {
      return Object.assign({}, item, { sourceLabel: calc.sourceLabel(item.source) })
    })
    var detailTotal = calc.getTotal(cart, priceMap, customPrices)
    var detailReport = record.report || calc.formatReport(cart, priceMap, customPrices)

    this.setData({
      detailVisible: true,
      detailTime: record.time || '',
      detailItems: detailItems,
      detailTotal: detailTotal,
      detailReport: detailReport,
      detailCart: Object.assign({}, cart),
      detailCustomPrices: Object.assign({}, customPrices)
    })
  },

  onCloseHistoryDetail: function () {
    this.setData({ detailVisible: false })
  },

  onCopyHistoryDetail: function () {
    if (!this.data.detailReport) return
    wx.setClipboardData({
      data: this.data.detailReport,
      fail: function () {
        wx.showToast({ title: '复制失败', icon: 'error' })
      }
    })
  },

  onRestoreHistory: function () {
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

  _restoreHistory: function () {
    try {
      wx.setStorageSync('current_cart', Object.assign({}, this.data.detailCart))
      wx.setStorageSync('custom_prices', Object.assign({}, this.data.detailCustomPrices))
      wx.setStorageSync('show_history_toast', 'restored')
    } catch (e) {
      wx.showToast({ title: '恢复失败', icon: 'none' })
      return
    }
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
          history.deleteHistory(id)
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
          history.clearHistory()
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
