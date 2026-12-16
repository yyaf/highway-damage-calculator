var prices = require('../../data/prices.js')
var calc = require('../../utils/calculator.js')
var usage = require('../../utils/usage-tracker.js')
var history = require('../../utils/history.js')
var search = require('../../utils/search.js')

function getAllItems() {
  var allItems = []
  prices.categories.forEach(function (cat) {
    cat.items.forEach(function (item) {
      allItems.push(Object.assign({}, item, { categoryName: cat.name }))
    })
  })
  return allItems
}

var _pageDef = {
  data: {
    priceMap: {},
    cart: {},
    searchKeyword: '',
    showDropdown: false,
    dropdownItems: [],
    displayCount: 0,
    total: 0,
    totalChinese: '',
    selectedCount: 0,
    selectedList: [],
    editingId: '',       // 正在编辑数量的 itemId
    editingValue: 0,     // 编辑中的实时数量
    editingPriceId: '',  // 正在编辑单价的 itemId
    editingPriceValue: 0,// 编辑中的实时单价
    customPrices: {},    // { itemId: customPrice } 自定义单价
    sourceLabel: { '1998': '38号', '1999': '263号', '2020': '352号' },
    inputFocus: false
  },

  onLoad: function () {
    var priceMap = calc.buildPriceMap()
    var savedCart = null
    var savedPrices = null

    try {
      savedCart = wx.getStorageSync('current_cart')
    } catch (e) {}

    try {
      savedPrices = wx.getStorageSync('custom_prices')
    } catch (e) {}

    var initialData = { priceMap: priceMap }
    var cleanCart = savedCart ? calc.sanitizeCart(savedCart, priceMap) : null
    if (cleanCart) initialData.cart = cleanCart
    if (savedPrices) initialData.customPrices = savedPrices
    this.setData(initialData)

    if (savedCart && cleanCart && Object.keys(cleanCart).length !== Object.keys(savedCart).length) {
      this.saveCart()
    }
    this.refreshSelected()
  },

  onShow: function () {
    // 从其他 tab 切回时刷新购物车（支持标准页直接添加项目 / 历史记录跳转）
    try {
      var savedCart = wx.getStorageSync('current_cart')
      if (savedCart) {
        var cleanCart = calc.sanitizeCart(savedCart, this.data.priceMap)
        this.setData({ cart: cleanCart })
        if (Object.keys(cleanCart).length !== Object.keys(savedCart).length) {
          this.saveCart()
        }
      }
    } catch (e) {}

    try {
      var savedPrices = wx.getStorageSync('custom_prices')
      if (savedPrices) {
        this.setData({ customPrices: savedPrices })
      }
    } catch (e) {}
    this.refreshSelected()
    // 历史记录跳转过来时显示提示
    try {
      if (wx.getStorageSync('show_history_toast')) {
        wx.setStorageSync('show_history_toast', false)
        wx.showToast({ title: '清单已复制' })
      }
    } catch (e) {}
    // 自定义 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
  },

  // 聚焦搜索框 — 展开浮层
  onSearchFocus: function () {
    if (!this.data.showDropdown) {
      this.openDropdown()
    }
  },

  // 点击下拉箭头 — 切换浮层
  onToggleDropdown: function () {
    if (this.data.showDropdown) {
      this.closeDropdown()
    } else {
      this.openDropdown()
    }
  },

  // 关闭浮层
  onDropdownClose: function () {
    this.closeDropdown()
  },

  // 打开浮层（加载全部物品按常用排序）
  openDropdown: function () {
    var sorted = search.filterItems(getAllItems(), '', usage.getUsageCounts())
    this.setData({
      showDropdown: true,
      dropdownItems: sorted,
      displayCount: sorted.length
    })
  },

  // 关闭浮层
  closeDropdown: function () {
    this.setData({
      showDropdown: false,
      searchKeyword: '',
      inputFocus: false
    })
  },

  // 搜索输入 — 实时过滤浮层内容
  onSearchInput: function (e) {
    var keyword = e.detail.value || ''
    this.setData({ searchKeyword: keyword })
    var sorted = search.filterItems(getAllItems(), keyword, usage.getUsageCounts())
    this.setData({
      dropdownItems: sorted,
      displayCount: sorted.length
    })
  },

  // 浮层内点击物品 — 直接 +1 并收起浮层
  onQuickAdd: function (e) {
    var itemId = e.currentTarget.dataset.id
    var cart = calc.addItem(Object.assign({}, this.data.cart), itemId)
    usage.recordUsage(itemId)
    this.setData({ cart: cart })
    this.refreshSelected()
    this.saveCart()
    this.closeDropdown()
  },

  // 已选清单中增加数量
  onIncrease: function (e) {
    var itemId = e.currentTarget.dataset.id
    var cart = calc.addItem(Object.assign({}, this.data.cart), itemId)
    usage.recordUsage(itemId)
    this.setData({ cart: cart })
    this.refreshSelected()
    this.saveCart()
  },

  // 已选清单中减少数量
  onDecrease: function (e) {
    var itemId = e.currentTarget.dataset.id
    var cart = calc.removeItem(Object.assign({}, this.data.cart), itemId)
    this.setData({ cart: cart })
    this.refreshSelected()
    this.saveCart()
  },

  // 直接删除该物品
  onRemoveItem: function (e) {
    var itemId = e.currentTarget.dataset.id
    var cart = calc.setQuantity(Object.assign({}, this.data.cart), itemId, 0)
    var changes = { cart: cart }
    if (this.data.editingId === itemId) {
      changes.editingId = ''
      changes.editingValue = 0
    }
    if (this.data.editingPriceId === itemId) {
      changes.editingPriceId = ''
      changes.editingPriceValue = 0
    }
    this.setData(changes)
    this.refreshSelected()
    this.saveCart()
  },

  // 开始手动编辑数量 — 点击数字切换为输入框
  onStartEditQty: function (e) {
    var itemId = e.currentTarget.dataset.id
    if (this.data.editingId && this.data.editingId !== itemId) {
      var cart = calc.setQuantity(Object.assign({}, this.data.cart), this.data.editingId, this.data.editingValue)
      this.setData({ cart: cart })
      this.refreshSelected()
      this.saveCart()
    }
    this.setData({
      editingId: itemId,
      editingValue: this.data.cart[itemId] || 0
    })
  },

  // 编辑过程中实时追踪输入值
  onEditQtyInput: function (e) {
    var val = parseInt(e.detail.value, 10)
    this.setData({ editingValue: isFinite(val) ? Math.max(0, val) : 0 })
  },

  // 点击空白区域 — 保存编辑内容后退出编辑
  onCancelEdit: function () {
    if (this.data.editingId) {
      var cart = calc.setQuantity(Object.assign({}, this.data.cart), this.data.editingId, this.data.editingValue)
      this.setData({ cart: cart, editingId: '', editingValue: 0 })
      this.refreshSelected()
      this.saveCart()
    }
    // 单价编辑中 → 保存后退出
    if (this.data.editingPriceId) {
      this._saveEditingPrice()
    }
  },

  // 完成手动编辑数量
  onEndEditQty: function (e) {
    var itemId = e.currentTarget.dataset.id
    var val = parseInt(e.detail.value) || 0
    var cart = calc.setQuantity(Object.assign({}, this.data.cart), itemId, val)
    this.setData({ cart: cart, editingId: '', editingValue: 0 })
    this.refreshSelected()
    this.saveCart()
  },

  // 刷新已选清单和合计
  refreshSelected: function () {
    var priceMap = this.data.priceMap
    var cart = calc.sanitizeCart(this.data.cart, priceMap)
    var cp = this.data.customPrices || {}
    var total = calc.getTotal(cart, priceMap, cp)
    var selectedList = calc.getDetail(cart, priceMap, cp)
    var totalChinese = calc.numberToChinese(total)

    this.setData({
      cart: cart,
      total: total,
      totalChinese: totalChinese,
      selectedCount: selectedList.length,
      selectedList: selectedList
    })
  },

  saveCart: function () {
    try { wx.setStorageSync('current_cart', this.data.cart) } catch (e) {}
  },

  saveCustomPrices: function () {
    try { wx.setStorageSync('custom_prices', this.data.customPrices) } catch (e) {}
  },

  // 清空全部
  onClearAll: function () {
    var that = this
    wx.showModal({
      title: '确认清空',
      content: '确定要清空所有已选项目吗？',
      success: function (res) {
        if (res.confirm) {
          that.setData({
            cart: {},
            customPrices: {},
            editingId: '',
            editingValue: 0,
            editingPriceId: '',
            editingPriceValue: 0
          })
          that.refreshSelected()
          that.saveCart()
          that.saveCustomPrices()
        }
      }
    })
  },

  // 开始编辑自定义单价
  onStartEditPrice: function (e) {
    var itemId = e.currentTarget.dataset.id
    if (this.data.editingPriceId && this.data.editingPriceId !== itemId) {
      this._saveEditingPrice()
    }
    var curVal = this.data.customPrices[itemId] || 0
    this.setData({ editingPriceId: itemId, editingPriceValue: curVal })
  },

  // 实时追踪单价输入
  onEditPriceInput: function (e) {
    var val = parseFloat(e.detail.value)
    this.setData({ editingPriceValue: isFinite(val) && val > 0 ? val : 0 })
  },

  // 保存正在编辑的单价
  _saveEditingPrice: function () {
    if (!this.data.editingPriceId) return
    var pid = this.data.editingPriceId
    var val = calc.roundMoney(this.data.editingPriceValue || 0)
    var cp = Object.assign({}, this.data.customPrices)
    if (val > 0) {
      cp[pid] = val
    } else {
      delete cp[pid]
    }
    this.setData({ customPrices: cp, editingPriceId: '', editingPriceValue: 0 })
    this.refreshSelected()
    this.saveCustomPrices()
  },

  // 完成单价编辑
  onEndEditPrice: function (e) {
    var itemId = e.currentTarget.dataset.id
    var val = calc.roundMoney(parseFloat(e.detail.value) || 0)
    var cp = Object.assign({}, this.data.customPrices)
    if (val > 0) {
      cp[itemId] = val
    } else {
      delete cp[itemId]
    }
    this.setData({ customPrices: cp, editingPriceId: '', editingPriceValue: 0 })
    this.refreshSelected()
    this.saveCustomPrices()
  },

  onCopyReport: function () {
    var priceMap = this.data.priceMap
    var cart = calc.sanitizeCart(this.data.cart, priceMap)
    var cp = this.data.customPrices || {}
    var report = calc.formatReport(cart, priceMap, cp)
    if (!report) {
      wx.showToast({ title: '请先选择损坏项目', icon: 'none' })
      return
    }
    var total = calc.getTotal(cart, priceMap, cp)
    wx.setClipboardData({
      data: report,
      success: function () {
        history.saveHistory(cart, total, report, cp)
        wx.showToast({ title: '已复制到剪贴板' })
      },
      fail: function () {
        wx.showToast({ title: '复制失败', icon: 'error' })
      }
    })
  },

  // 阻止浮层遮罩下滚动穿透
  preventMove: function () {}
}
Page(_pageDef)
module.exports = { pageDef: _pageDef }
