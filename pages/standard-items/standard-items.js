var prices = require('../../data/prices.js')
var calculator = require('../../utils/calculator.js')
var usageTracker = require('../../utils/usage-tracker.js')
var idMatcher = require('../../utils/calc-id-matcher.js')
var search = require('../../utils/search.js')

var CART_KEY = 'current_cart'
var CUSTOM_PRICES_KEY = 'custom_prices'
var _knownItemIds = null

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isKnownItemId(id) {
  if (!_knownItemIds) {
    _knownItemIds = {}
    var lookup = idMatcher.buildLookupStructures()
    lookup.masterList.forEach(function (item) { _knownItemIds[item.id] = true })
  }
  return !!_knownItemIds[id]
}

function readCart() {
  try {
    var raw = wx.getStorageSync(CART_KEY)
    if (!isPlainObject(raw)) return {}
    var clean = {}
    for (var id in raw) {
      if (!raw.hasOwnProperty(id)) continue
      var qty = calculator.parseQuantity(raw[id], { clamp: true })
      if (qty > 0 && isKnownItemId(id)) clean[id] = qty
    }
    return clean
  } catch (e) {
    return {}
  }
}

function readCustomPrices() {
  try {
    var raw = wx.getStorageSync(CUSTOM_PRICES_KEY)
    return isPlainObject(raw) ? Object.assign({}, raw) : {}
  } catch (e) {
    return {}
  }
}

function writeCart(cart) {
  try {
    wx.setStorageSync(CART_KEY, cart)
    return true
  } catch (e) {
    return false
  }
}

function writeState(cart, customPrices) {
  var previousCart = readCart()
  var previousPrices = readCustomPrices()
  try {
    wx.setStorageSync(CART_KEY, cart)
    wx.setStorageSync(CUSTOM_PRICES_KEY, customPrices)
    return true
  } catch (e) {
    try {
      wx.setStorageSync(CART_KEY, previousCart)
      wx.setStorageSync(CUSTOM_PRICES_KEY, previousPrices)
    } catch (rollbackError) {}
    return false
  }
}

function countCart(cart) {
  var count = 0
  if (!isPlainObject(cart)) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && calculator.parseQuantity(cart[id], { clamp: true }) > 0) count++
  }
  return count
}

var _pageDef = {
  data: {
    standardName: '',
    docCode: '',
    categories: [],
    activeCategoryId: '',
    scrollTop: 0,
    standardItemCount: 0,
    cartCount: 0,
    searchKeyword: '',
    isSearching: false,
    searchResults: [],
    undoVisible: false,
    undoText: ''
  },

  onLoad: function (options) {
    var id = options.id
    var std = null
    for (var i = 0; i < prices.standards.length; i++) {
      if (prices.standards[i].id === id) {
        std = prices.standards[i]
        break
      }
    }

    if (!std) {
      wx.showToast({ title: '标准未找到', icon: 'error' })
      wx.navigateBack()
      return
    }

    wx.setNavigationBarTitle({ title: std.docCode })

    // 存储来源 ID，供匹配时使用
    this._sourceId = std.id

    // 构建运行时查找结构
    var lookup = idMatcher.buildLookupStructures()
    this._idMap = lookup.idMap
    this._masterList = lookup.masterList

    // 加载购物车并关联计算器 ID
    var cart = readCart()
    var categories = this._attachCalcInfo(std.categories, cart)
    var total = 0
    categories.forEach(function (cat) { total += cat.items.length })

    this.setData({
      standardName: std.name,
      docCode: std.docCode,
      categories: categories,
      activeCategoryId: categories[0] ? categories[0].id : '',
      standardItemCount: total,
      cartCount: countCart(cart)
    })
  },

  onShow: function () {
    // 从计算器 tab 切回时仅刷新 _inCart 状态，避免重跑全量 findCalcId
    if (!this._idMap) return
    var cart = readCart()
    this._refreshCartStatus(this.data.categories, cart)
    this.setData({ cartCount: countCart(cart) })
  },

  // 给分类项目附加计算器 ID 和购物车状态
  _attachCalcInfo: function (categories, cart) {
    var idMap = this._idMap || {}
    var masterList = this._masterList || []
    var self = this

    return categories.map(function (cat) {
      var items = cat.items.map(function (item, index) {
        // 复用已有 _calcId（onShow 回退场景），避免重复匹配
        var calcId = item._calcId
        if (!calcId) {
          calcId = idMatcher.findCalcId(item.name, item.spec || '', idMap, masterList, self._sourceId, {
            price: item.price,
            unit: item.unit
          })
        }
        return {
          _key: cat.id + '_' + index,
          name: item.name,
          spec: item.spec,
          unit: item.unit,
          price: item.price,
          _calcId: calcId,
          _inCart: !!(calcId && cart[calcId] > 0)
        }
      })
      return {
        id: cat.id,
        name: cat.name,
        items: items,
        count: items.length
      }
    })
  },

  // 轻量刷新：仅更新 _inCart 状态，不复跑 findCalcId
  _refreshCartStatus: function (categories, cart) {
    var data = {}
    for (var ci = 0; ci < categories.length; ci++) {
      var items = categories[ci].items
      for (var ii = 0; ii < items.length; ii++) {
        var item = items[ii]
        var inCart = !!(item._calcId && cart[item._calcId] > 0)
        if (item._inCart !== inCart) {
          data['categories[' + ci + '].items[' + ii + ']._inCart'] = inCart
        }
      }
    }
    if (Object.keys(data).length > 0) {
      this.setData(data)
      if (this.data.isSearching) {
        this._refreshSearchResults(this.data.searchKeyword, this.data.categories)
      }
    }
  },

  _buildSearchItems: function (categories) {
    var items = []
    categories.forEach(function (cat) {
      cat.items.forEach(function (item) {
        items.push(Object.assign({}, item, { categoryName: cat.name }))
      })
    })
    return items
  },

  _refreshSearchResults: function (keyword, categories) {
    var trimmed = String(keyword || '').trim()
    if (!trimmed) {
      this.setData({ isSearching: false, searchResults: [] })
      return
    }
    var results = search.filterItems(this._buildSearchItems(categories), keyword, {})
    this.setData({ isSearching: true, searchResults: results })
  },

  _findItemName: function (calcId, categories) {
    for (var i = 0; i < categories.length; i++) {
      var items = categories[i].items
      for (var j = 0; j < items.length; j++) {
        if (items[j]._calcId === calcId) return items[j].name
      }
    }
    return ''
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
      customPrices: Object.assign({}, customPricesSnapshot || {})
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
    var cart = Object.assign({}, snapshot.cart)
    if (!writeState(cart, Object.assign({}, snapshot.customPrices))) {
      wx.showToast({ title: '恢复失败', icon: 'none' })
      return
    }
    if (this._undoTimer) clearTimeout(this._undoTimer)
    this._undoTimer = null
    this._undoSnapshot = null
    this.setData({
      cartCount: countCart(cart),
      undoVisible: false,
      undoText: ''
    })
    this._refreshCartStatus(this.data.categories, cart)
  },

  onCategoryTap: function (e) {
    var id = e.currentTarget.dataset.id
    if (id === this.data.activeCategoryId) return
    this.setData({
      activeCategoryId: id,
      scrollTop: this.data.scrollTop === 0 ? 1 : 0
    })
  },

  onSearchInput: function (e) {
    var keyword = e.detail.value || ''
    this.setData({ searchKeyword: keyword })
    this._refreshSearchResults(keyword, this.data.categories)
  },

  onClearStandardSearch: function () {
    this.setData({
      searchKeyword: '',
      isSearching: false,
      searchResults: []
    })
  },

  // 点击整张项目卡片切换添加/移除
  onAddItem: function (e) {
    var calcId = e.currentTarget.dataset.calcId
    if (!calcId) {
      wx.showToast({ title: '该项目暂无法关联计算器', icon: 'none' })
      return
    }

    this._invalidateUndo()
    var cart = Object.assign({}, readCart())
    var previousCart = Object.assign({}, cart)
    var previousPrices = readCustomPrices()
    var itemName = this._findItemName(calcId, this.data.categories)

    if (cart[calcId] && cart[calcId] > 0) {
      // 已在购物车中 → 移除
      delete cart[calcId]
      var customPrices = Object.assign({}, previousPrices)
      delete customPrices[calcId]
      if (!writeState(cart, customPrices)) {
        wx.showToast({ title: '保存失败', icon: 'none' })
        return
      }

      this.setData({ cartCount: countCart(cart) })
      this._refreshCartStatus(this.data.categories, cart)
      this._showUndo('已移除：' + (itemName || '项目'), previousCart, previousPrices)
    } else {
      // 不在购物车中 → 添加
      cart = calculator.addItem(cart, calcId)
      if (!writeCart(cart)) {
        wx.showToast({ title: '保存失败', icon: 'none' })
        return
      }

      usageTracker.recordUsage(calcId)

      this.setData({ cartCount: countCart(cart) })
      this._refreshCartStatus(this.data.categories, cart)

      wx.showToast({ title: '已添加到计算器', icon: 'success', duration: 1000 })
    }
  },

  onUnload: function () {
    if (this._undoTimer) clearTimeout(this._undoTimer)
    this._undoTimer = null
    this._undoSnapshot = null
  }
}

Page(_pageDef)
module.exports = { pageDef: _pageDef }
