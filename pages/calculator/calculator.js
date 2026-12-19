var prices = require('../../data/prices.js')
var calc = require('../../utils/calculator.js')
var usage = require('../../utils/usage-tracker.js')
var history = require('../../utils/history.js')
var search = require('../../utils/search.js')

var _allItemsCache = null

function getAllItems() {
  if (_allItemsCache) return _allItemsCache
  var allItems = []
  prices.categories.forEach(function (cat) {
    cat.items.forEach(function (item) {
      allItems.push(Object.assign({}, item, {
        categoryId: cat.id,
        categoryName: cat.name,
        priority: search.getPriority(item)
      }))
    })
  })
  _allItemsCache = allItems
  return allItems
}

function getCategoryFilters() {
  var list = [{ id: 'common', name: '常用' }]
  prices.categories.forEach(function (cat) {
    list.push({ id: cat.id, name: cat.name })
  })
  return list
}

var _pageDef = {
  data: {
    priceMap: {},
    cart: {},
    searchKeyword: '',
    showDropdown: false,
    dropdownItems: [],
    dropdownHeaderText: '',
    categoryFilters: getCategoryFilters(),
    activeCategoryId: 'common',
    isSearching: false,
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
    inputFocus: false,
    incompleteCount: 0,
    undoVisible: false,
    undoText: ''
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

    var cleanPrices = calc.sanitizeCustomPrices(savedPrices, priceMap)
    var initialData = { priceMap: priceMap, customPrices: cleanPrices }
    var cleanCart = savedCart ? calc.sanitizeCart(savedCart, priceMap) : null
    if (cleanCart) initialData.cart = cleanCart
    this.setData(initialData)

    if (savedCart && cleanCart && JSON.stringify(savedCart) !== JSON.stringify(cleanCart)) {
      this.saveCart()
    }
    if (savedPrices && JSON.stringify(savedPrices) !== JSON.stringify(cleanPrices)) {
      this.saveCustomPrices()
    }
    this.refreshSelected()
  },

  onShow: function () {
    // 从其他 tab 切回时刷新购物车（支持标准页直接添加项目 / 历史记录跳转）
    var stateChanged = false
    try {
      var savedCart = wx.getStorageSync('current_cart')
      if (savedCart) {
        var cleanCart = calc.sanitizeCart(savedCart, this.data.priceMap)
        if (JSON.stringify(this.data.cart) !== JSON.stringify(cleanCart)) stateChanged = true
        this.setData({ cart: cleanCart })
        if (JSON.stringify(savedCart) !== JSON.stringify(cleanCart)) {
          this.saveCart()
        }
      }
    } catch (e) {}

    try {
      var savedPrices = wx.getStorageSync('custom_prices')
      var cleanPrices = calc.sanitizeCustomPrices(savedPrices, this.data.priceMap)
      if (JSON.stringify(this.data.customPrices) !== JSON.stringify(cleanPrices)) stateChanged = true
      this.setData({ customPrices: cleanPrices })
      if (savedPrices && JSON.stringify(savedPrices) !== JSON.stringify(cleanPrices)) {
        this.saveCustomPrices()
      }
    } catch (e) {}
    if (stateChanged) this._invalidateUndo()
    this.refreshSelected()
    // 历史记录跳转过来时显示提示
    try {
      var historyToast = wx.getStorageSync('show_history_toast')
      if (historyToast) {
        wx.setStorageSync('show_history_toast', false)
        wx.showToast({ title: historyToast === 'restored' ? '清单已恢复' : '清单已复制' })
      }
    } catch (e) {}
    // 自定义 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0, cartCount: this.data.selectedCount })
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

  // 打开浮层（默认展示常用项目和分类入口）
  openDropdown: function () {
    this.setData({
      showDropdown: true,
      searchKeyword: '',
      activeCategoryId: 'common'
    })
    this._refreshDropdown('', 'common')
  },

  // 关闭浮层
  closeDropdown: function () {
    this.setData({
      showDropdown: false,
      searchKeyword: '',
      activeCategoryId: 'common',
      inputFocus: false
    })
  },

  _refreshDropdown: function (keyword, categoryId) {
    var allItems = getAllItems()
    var counts = usage.getUsageCounts()
    var trimmed = String(keyword || '').trim()
    var results = []
    var headerText = ''

    if (trimmed) {
      results = search.filterItems(allItems, keyword, counts)
      headerText = '找到 ' + results.length + ' 项 · 按相关度排序'
    } else if (categoryId && categoryId !== 'common') {
      var category = prices.categories.filter(function (cat) { return cat.id === categoryId })[0]
      var categoryItems = allItems.filter(function (item) { return item.categoryId === categoryId })
      results = search.filterItems(categoryItems, '', counts, { standardFirst: true })
      headerText = (category ? category.name : '分类') + ' · ' + results.length + ' 项'
    } else {
      var common = search.filterItems(allItems, '', counts)
      results = common.slice(0, 20)
      headerText = '常用项目 · 显示前 ' + results.length + ' 项'
    }

    this.setData({
      dropdownItems: results,
      displayCount: results.length,
      dropdownHeaderText: headerText,
      isSearching: !!trimmed
    })
  },

  // 搜索输入 — 实时过滤浮层内容
  onSearchInput: function (e) {
    var keyword = e.detail.value || ''
    this.setData({ searchKeyword: keyword })
    this._refreshDropdown(keyword, this.data.activeCategoryId)
  },

  onSearchConfirm: function () {
    this.setData({ inputFocus: false })
  },

  onClearSearch: function () {
    this.setData({ searchKeyword: '', inputFocus: true })
    this._refreshDropdown('', this.data.activeCategoryId)
  },

  onCategoryFilterTap: function (e) {
    var categoryId = e.currentTarget.dataset.id
    this.setData({
      activeCategoryId: categoryId,
      searchKeyword: '',
      inputFocus: false
    })
    this._refreshDropdown('', categoryId)
  },

  onEmptyCta: function () {
    this.openDropdown()
    this.setData({ inputFocus: true })
  },

  // 浮层内点击物品 — 直接 +1，保持浮层打开便于连续添加
  onQuickAdd: function (e) {
    var itemId = e.currentTarget.dataset.id
    if (!this.data.priceMap[itemId]) return
    var currentQty = calc.parseQuantity(this.data.cart[itemId], { clamp: true }) || 0
    if (currentQty >= calc.MAX_QUANTITY) {
      wx.showToast({ title: '数量已达上限', icon: 'none' })
      return
    }
    this._invalidateUndo()
    var cart = calc.addItem(Object.assign({}, this.data.cart), itemId)
    usage.recordUsage(itemId)
    this.setData({ cart: cart })
    this.refreshSelected()
    this.saveCart()
  },

  // 已选清单中增加数量
  onIncrease: function (e) {
    var itemId = e.currentTarget.dataset.id
    if (!this.data.priceMap[itemId]) return
    var currentQty = calc.parseQuantity(this.data.cart[itemId], { clamp: true }) || 0
    if (currentQty >= calc.MAX_QUANTITY) {
      wx.showToast({ title: '数量已达上限', icon: 'none' })
      return
    }
    this._invalidateUndo()
    var cart = calc.addItem(Object.assign({}, this.data.cart), itemId)
    usage.recordUsage(itemId)
    this.setData({ cart: cart })
    this.refreshSelected()
    this.saveCart()
  },

  // 已选清单中减少数量
  onDecrease: function (e) {
    this._invalidateUndo()
    var itemId = e.currentTarget.dataset.id
    var oldCart = Object.assign({}, this.data.cart)
    var oldPrices = Object.assign({}, this.data.customPrices)
    var oldQty = oldCart[itemId] || 0
    var cart = calc.removeItem(Object.assign({}, oldCart), itemId)
    var cp = Object.assign({}, oldPrices)
    if (!cart[itemId]) delete cp[itemId]
    this.setData({ cart: cart, customPrices: cp })
    this.refreshSelected()
    this.saveCart()
    if (oldQty > 0 && !cart[itemId]) {
      this.saveCustomPrices()
      this._showUndo('已移除：' + this._getItemName(itemId), oldCart, oldPrices)
    }
  },

  // 直接删除该物品
  onRemoveItem: function (e) {
    this._invalidateUndo()
    var itemId = e.currentTarget.dataset.id
    var oldCart = Object.assign({}, this.data.cart)
    var oldPrices = Object.assign({}, this.data.customPrices)
    var cart = calc.setQuantity(Object.assign({}, this.data.cart), itemId, 0)
    var cp = Object.assign({}, oldPrices)
    delete cp[itemId]
    var changes = { cart: cart, customPrices: cp }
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
    this.saveCustomPrices()
    this._showUndo('已移除：' + this._getItemName(itemId), oldCart, oldPrices)
  },

  // 开始手动编辑数量 — 点击数字切换为输入框
  onStartEditQty: function (e) {
    this._invalidateUndo()
    if (this.data.editingPriceId) this._saveEditingPrice()
    var itemId = e.currentTarget.dataset.id
    if (this.data.editingId && this.data.editingId !== itemId) {
      this._commitQuantity(this.data.editingId, this.data.editingValue, true)
    }
    this.setData({
      editingId: itemId,
      editingValue: this.data.cart[itemId] || 0
    })
  },

  // 编辑过程中实时追踪输入值
  onEditQtyInput: function (e) {
    this.setData({ editingValue: e.detail.value == null ? '' : e.detail.value })
  },

  _commitQuantity: function (itemId, rawValue, showUndoOnZero) {
    var qty = calc.parseQuantity(rawValue)
    if (qty === null) {
      wx.showToast({ title: '数量需为 0-' + calc.MAX_QUANTITY + ' 的整数', icon: 'none' })
      this.setData({ editingId: '', editingValue: 0 })
      return false
    }

    var oldCart = Object.assign({}, this.data.cart)
    var oldPrices = Object.assign({}, this.data.customPrices)
    var cart = calc.setQuantity(Object.assign({}, oldCart), itemId, qty)
    var cp = Object.assign({}, oldPrices)
    if (qty === 0) delete cp[itemId]
    this.setData({ cart: cart, customPrices: cp, editingId: '', editingValue: 0 })
    this.refreshSelected()
    this.saveCart()
    if (qty === 0) {
      this.saveCustomPrices()
      if (showUndoOnZero && oldCart[itemId] > 0) {
        this._showUndo('已移除：' + this._getItemName(itemId), oldCart, oldPrices)
      }
    }
    return true
  },

  // 点击空白区域 — 保存编辑内容后退出编辑
  onCancelEdit: function () {
    this._invalidateUndo()
    // 单价编辑中 → 保存后退出
    if (this.data.editingPriceId) {
      this._saveEditingPrice()
    }
    if (this.data.editingId) {
      this._commitQuantity(this.data.editingId, this.data.editingValue, true)
    }
  },

  // 完成手动编辑数量
  onEndEditQty: function (e) {
    this._invalidateUndo()
    var itemId = e.currentTarget.dataset.id
    this._commitQuantity(itemId, e.detail.value, true)
  },

  // 刷新已选清单和合计
  refreshSelected: function () {
    var priceMap = this.data.priceMap
    var cart = calc.sanitizeCart(this.data.cart, priceMap)
    var cp = calc.sanitizeCustomPrices(this.data.customPrices, priceMap)
    var total = calc.getTotal(cart, priceMap, cp)
    var selectedList = calc.getDetail(cart, priceMap, cp)
    var totalChinese = calc.numberToChinese(total)
    var incompleteItems = calc.getIncompleteItems(cart, priceMap, cp)

    this.setData({
      cart: cart,
      customPrices: cp,
      total: total,
      totalChinese: totalChinese,
      selectedCount: selectedList.length,
      selectedList: selectedList,
      incompleteCount: incompleteItems.length
    })

    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0, cartCount: selectedList.length })
    }
  },

  saveCart: function () {
    try {
      wx.setStorageSync('current_cart', this.data.cart)
      return true
    } catch (e) {
      wx.showToast({ title: '购物车保存失败', icon: 'none' })
      return false
    }
  },

  saveCustomPrices: function () {
    try {
      wx.setStorageSync('custom_prices', this.data.customPrices)
      return true
    } catch (e) {
      wx.showToast({ title: '单价保存失败', icon: 'none' })
      return false
    }
  },

  _getItemName: function (itemId) {
    var item = this.data.priceMap[itemId]
    return item ? item.name : '项目'
  },

  _invalidateUndo: function () {
    if (this._undoTimer) {
      clearTimeout(this._undoTimer)
      this._undoTimer = null
    }
    this._undoSnapshot = null
    if (this.data.undoVisible) {
      this.setData({ undoVisible: false, undoText: '' })
    }
  },

  _showUndo: function (text, cartSnapshot, customPricesSnapshot) {
    if (this._undoTimer) clearTimeout(this._undoTimer)
    this._undoSnapshot = {
      cart: Object.assign({}, cartSnapshot),
      customPrices: Object.assign({}, customPricesSnapshot)
    }
    this.setData({ undoVisible: true, undoText: text })
    var that = this
    this._undoTimer = setTimeout(function () {
      that._undoTimer = null
      that._undoSnapshot = null
      that.setData({ undoVisible: false, undoText: '' })
    }, 4500)
    if (this._undoTimer && typeof this._undoTimer.unref === 'function') {
      this._undoTimer.unref()
    }
  },

  onUndoRemove: function () {
    if (!this._undoSnapshot) return
    var snapshot = this._undoSnapshot
    if (this._undoTimer) clearTimeout(this._undoTimer)
    this._undoTimer = null
    this._undoSnapshot = null
    this.setData({
      cart: Object.assign({}, snapshot.cart),
      customPrices: Object.assign({}, snapshot.customPrices),
      undoVisible: false,
      undoText: ''
    })
    this.refreshSelected()
    this.saveCart()
    this.saveCustomPrices()
  },

  // 清空全部
  onClearAll: function () {
    var that = this
    wx.showModal({
      title: '确认清空',
      content: '确定要清空所有已选项目吗？',
      success: function (res) {
        if (res.confirm) {
          var oldCart = Object.assign({}, that.data.cart)
          var oldPrices = Object.assign({}, that.data.customPrices)
          that._invalidateUndo()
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
          that._showUndo('已清空清单', oldCart, oldPrices)
        }
      }
    })
  },

  // 开始编辑自定义单价
  onStartEditPrice: function (e) {
    if (this.data.editingId) {
      this._commitQuantity(this.data.editingId, this.data.editingValue, true)
    }
    var itemId = e.currentTarget.dataset.id
    if (this.data.editingPriceId && this.data.editingPriceId !== itemId) {
      this._saveEditingPrice()
    }
    var curVal = this.data.customPrices[itemId] || 0
    this.setData({ editingPriceId: itemId, editingPriceValue: curVal })
  },

  // 实时追踪单价输入
  onEditPriceInput: function (e) {
    this.setData({ editingPriceValue: e.detail.value == null ? '' : e.detail.value })
  },

  // 保存正在编辑的单价
  _saveEditingPrice: function () {
    if (!this.data.editingPriceId) return
    this._invalidateUndo()
    var pid = this.data.editingPriceId
    var val = calc.parsePrice(this.data.editingPriceValue)
    if (val === null) {
      wx.showToast({ title: '请输入 0-' + calc.MAX_CUSTOM_PRICE + ' 的有效单价', icon: 'none' })
      this.setData({ editingPriceId: '', editingPriceValue: 0 })
      return
    }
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
    this._invalidateUndo()
    var itemId = e.currentTarget.dataset.id
    var val = calc.parsePrice(e.detail.value)
    if (val === null) {
      wx.showToast({ title: '请输入 0-' + calc.MAX_CUSTOM_PRICE + ' 的有效单价', icon: 'none' })
      this.setData({ editingPriceId: '', editingPriceValue: 0 })
      return
    }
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
    var cp = calc.sanitizeCustomPrices(this.data.customPrices, priceMap)
    var incomplete = calc.getIncompleteItems(cart, priceMap, cp)
    if (incomplete.length > 0) {
      var that = this
      wx.showModal({
        title: '还有项目未填写单价',
        content: '仍有 ' + incomplete.length + ' 项“按实计算”项目未填写单价，继续复制将按 0 元计算。',
        confirmText: '仍然复制',
        cancelText: '去填写',
        success: function (res) {
          if (res.confirm) {
            that._copyReport(cart, priceMap, cp)
          } else if (res.cancel) {
            that.setData({
              editingPriceId: incomplete[0].id,
              editingPriceValue: 0
            })
          }
        }
      })
      return
    }
    this._copyReport(cart, priceMap, cp)
  },

  _copyReport: function (cart, priceMap, cp) {
    var report = calc.formatReport(cart, priceMap, cp)
    if (!report) {
      wx.showToast({ title: '请先选择损坏项目', icon: 'none' })
      return
    }
    var total = calc.getTotal(cart, priceMap, cp)
    var detail = calc.getDetail(cart, priceMap, cp)
    wx.setClipboardData({
      data: report,
      success: function () {
        var saved = history.saveHistory(cart, total, report, cp, detail)
        if (!saved) {
          wx.showToast({ title: '已复制，但历史记录保存失败', icon: 'none' })
        }
      },
      fail: function () {
        wx.showToast({ title: '复制失败', icon: 'error' })
      }
    })
  },

  // 阻止浮层遮罩下滚动穿透
  preventMove: function () {},

  onUnload: function () {
    if (this._undoTimer) clearTimeout(this._undoTimer)
    this._undoTimer = null
    this._undoSnapshot = null
  }
}
Page(_pageDef)
module.exports = { pageDef: _pageDef }
