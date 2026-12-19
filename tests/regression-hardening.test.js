var { describe, it, beforeEach } = require('node:test')
var assert = require('node:assert')

var wxm = require('./wx-mock.js')
wxm.setup()

var calc = require('../utils/calculator.js')
var history = require('../utils/history.js')
var search = require('../utils/search.js')
var prices = require('../data/prices.js')
var calculatorPage = require('../pages/calculator/calculator.js').pageDef
var profilePage = require('../pages/profile/profile.js').pageDef

function createPageContext(def) {
  var ctx = {
    data: JSON.parse(JSON.stringify(def.data)),
    setData: function (obj) { Object.assign(this.data, obj) }
  }
  for (var key in def) {
    if (typeof def[key] === 'function') ctx[key] = def[key].bind(ctx)
  }
  return ctx
}

describe('回归加固：计算边界与损坏输入', function () {
  var priceMap = calc.buildPriceMap()

  it('非对象购物车不会让金额与统计函数崩溃', function () {
    assert.deepStrictEqual(calc.sanitizeCart('corrupt', priceMap), {})
    assert.strictEqual(calc.getTotal('corrupt', priceMap), 0)
    assert.deepStrictEqual(calc.getDetail([], priceMap), [])
    assert.strictEqual(calc.getSelectedCount('corrupt', priceMap), 0)
    assert.deepStrictEqual(calc.getIncompleteItems('corrupt', priceMap), [])
  })

  it('数量和单价严格校验上限与非法值', function () {
    assert.strictEqual(calc.parseQuantity('8'), 8)
    assert.strictEqual(calc.parseQuantity('1e3'), null)
    assert.strictEqual(calc.parseQuantity(3.7), null)
    assert.strictEqual(calc.parseQuantity(calc.MAX_QUANTITY + 1), null)
    assert.strictEqual(calc.parseQuantity(calc.MAX_QUANTITY + 1, { clamp: true }), calc.MAX_QUANTITY)

    assert.strictEqual(calc.parsePrice('1.005'), 1.01)
    assert.strictEqual(calc.parsePrice('.5'), 0.5)
    assert.strictEqual(calc.parsePrice(calc.MAX_CUSTOM_PRICE + 1), null)
    assert.strictEqual(calc.parsePrice(1e308), null)

    var cart = calc.addItem({ 'tri-130-high': calc.MAX_QUANTITY }, 'tri-130-high')
    assert.strictEqual(cart['tri-130-high'], calc.MAX_QUANTITY)
  })

  it('超大金额与中文大写不会产生 Infinity、undefined 或科学计数法', function () {
    assert.strictEqual(calc.formatMoney(2.96345e21), '2963450000000000000000')
    assert.strictEqual(calc.formatMoney(1e308), '0')
    assert.strictEqual(calc.roundMoney(1e308), 0)
    assert.strictEqual(calc.numberToChinese(2.96345e21), '')
    assert.strictEqual(calc.numberToChinese(1e308), '')
  })

  it('损坏的自定义单价会被清理，非法值不会覆盖标准价', function () {
    var clean = calc.sanitizeCustomPrices({
      'tri-130-high': '1.005',
      'post-gantry': -1,
      'fiber-38': 'bad',
      'ghost': 10
    }, priceMap)
    assert.deepStrictEqual(clean, { 'tri-130-high': 1.01 })
    assert.strictEqual(calc.getSubtotal('tri-130-high', 2, priceMap, { 'tri-130-high': 1e308 }), 4240)
  })
})

describe('回归加固：历史记录结构与异常存储', function () {
  beforeEach(function () {
    wxm.resetStorage()
  })

  it('新历史记录保存版本号和独立项目快照', function () {
    var items = [{
      id: 'tri-130-high',
      name: '三角形反光标志牌',
      spec: '边长130cm 高强级',
      unit: '块',
      source: '1998',
      price: 2120,
      effectivePrice: 1000,
      quantity: 2,
      subtotal: 2000
    }]
    assert.strictEqual(history.saveHistory({ 'tri-130-high': 2 }, 2000, '报告', { 'tri-130-high': 1000 }, items), true)
    items[0].effectivePrice = 9999
    var record = history.getHistory()[0]
    assert.strictEqual(record.schemaVersion, history.SCHEMA_VERSION)
    assert.strictEqual(record.items.length, 1)
    assert.strictEqual(record.items[0].effectivePrice, 1000)
  })

  it('非数组历史与损坏条目会被安全处理', function () {
    wxm.setStorageSyncValue('calc_history', 'corrupt')
    assert.deepStrictEqual(history.getHistory(), [])

    wxm.setStorageSyncValue('calc_history', [null, { bad: true }, {
      id: 'legacy-1',
      time: '2026-01-01 10:00',
      cart: { 'a': 1 },
      total: 10,
      report: '旧报告'
    }])
    var list = history.getHistory()
    assert.strictEqual(list.length, 1)
    assert.strictEqual(list[0].schemaVersion, 1)
    assert.strictEqual(list[0].items, null)
    assert.deepStrictEqual(list[0].customPrices, {})
  })

  it('写入失败时返回失败状态且不覆盖已有记录', function () {
    history.saveHistory({ 'a': 1 }, 10, '原报告')
    wxm.setStorageError(true)
    assert.strictEqual(history.saveHistory({ 'b': 2 }, 20, '新报告'), false)
    assert.strictEqual(history.clearHistory(), false)
    var readResult = history.deleteHistory('none')
    wxm.setStorageError(false)
    assert.strictEqual(readResult.ok, false)
    assert.strictEqual(history.getHistory().length, 1)
  })

  it('deleteHistory 返回明确结构', function () {
    history.saveHistory({ 'a': 1 }, 10, '一')
    history.saveHistory({ 'b': 2 }, 20, '二')
    var first = history.getHistory()[0]
    var result = history.deleteHistory(first.id)
    assert.strictEqual(result.ok, true)
    assert.strictEqual(result.list.length, 1)
    assert.strictEqual(result.list[0].report, '一')
  })
})

describe('回归加固：页面状态与自定义单价生命周期', function () {
  var pageCtx

  beforeEach(function () {
    wxm.resetStorage()
    pageCtx = createPageContext(calculatorPage)
    pageCtx.onLoad()
  })

  it('清空全部会清理自定义单价并持久化，撤销后恢复', function () {
    pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'post-gantry' } } })
    pageCtx.onEndEditPrice({ currentTarget: { dataset: { id: 'post-gantry' } }, detail: { value: '300' } })
    assert.strictEqual(pageCtx.data.total, 300)

    var originalShowModal = wx.showModal
    wx.showModal = function (opts) { opts.success({ confirm: true }) }
    try {
      pageCtx.onClearAll()
    } finally {
      wx.showModal = originalShowModal
    }
    assert.deepStrictEqual(pageCtx.data.cart, {})
    assert.deepStrictEqual(pageCtx.data.customPrices, {})
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), {})
    assert.deepStrictEqual(wxm.getStorageSync('custom_prices'), {})

    pageCtx.onUndoRemove()
    assert.strictEqual(pageCtx.data.cart['post-gantry'], 1)
    assert.strictEqual(pageCtx.data.customPrices['post-gantry'], 300)
    assert.strictEqual(wxm.getStorageSync('custom_prices')['post-gantry'], 300)
  })

  it('数量输入清空后点击空白不会删除项目', function () {
    pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'tri-130-high' } } })
    pageCtx.onStartEditQty({ currentTarget: { dataset: { id: 'tri-130-high' } } })
    pageCtx.onEditQtyInput({ detail: { value: '' } })
    pageCtx.onCancelEdit()
    assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
    assert.strictEqual(pageCtx.data.undoVisible, false)
  })

  it('复制后的历史快照不受当前购物车后续修改影响', function () {
    pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'tri-130-high' } } })
    pageCtx.onCopyReport()
    pageCtx.data.cart['tri-130-high'] = 99
    var record = wxm.getStorageSync('calc_history')[0]
    assert.strictEqual(record.items.length, 1)
    assert.strictEqual(record.items[0].quantity, 1)
    assert.strictEqual(record.items[0].subtotal, 2120)
  })
})

describe('回归加固：旧历史兼容提示与恢复保护', function () {
  var pageCtx

  beforeEach(function () {
    wxm.resetStorage()
    pageCtx = createPageContext(profilePage)
  })

  it('无快照的旧记录保留原合计并提示按当前标准展示明细', function () {
    history.saveHistory({ 'tri-130-high': 1 }, 123, '旧记录报告', {})
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })
    assert.strictEqual(pageCtx.data.detailTotal, 123)
    assert.strictEqual(pageCtx.data.detailItems.length, 1)
    assert.ok(pageCtx.data.detailNotice.indexOf('旧记录未保存项目快照') !== -1)
  })

  it('包含已移除 ID 的旧记录会阻止恢复并保留当前购物车', function () {
    history.saveHistory({ 'warn-post-89': 2 }, 600, '旧版本报告', {})
    var record = history.getHistory()[0]
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1 })
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
    } finally {
      wx.showModal = originalShowModal
    }
    assert.ok(modalOptions)
    assert.strictEqual(modalOptions.title, '无法恢复历史清单')
    assert.strictEqual(modalOptions.showCancel, false)
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })
  })

  it('旧报告含自定义单价但未保存单价时阻止恢复', function () {
    history.saveHistory({ 'post-gantry': 1 }, 300, '路产损坏清单：(按实计算) (单价¥300)', {})
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
    } finally {
      wx.showModal = originalShowModal
    }
    assert.ok(modalOptions)
    assert.strictEqual(modalOptions.title, '无法恢复历史清单')
    assert.ok(modalOptions.content.indexOf('自定义单价') !== -1)
  })
})

describe('回归加固：标准原文搜索一致性', function () {
  it('标准详情原文可检索到对应计算器项目', function () {
    var items = []
    prices.categories.forEach(function (cat) {
      cat.items.forEach(function (item) {
        items.push(Object.assign({}, item, { categoryName: cat.name }))
      })
    })
    assert.ok(search.filterItems(items, '高75cm 带反光套', {}).length >= 2)
    assert.ok(search.filterItems(items, '（桥）', {}).length >= 1)
    assert.ok(search.filterItems(items, 'Φ89', {}).length >= 2)
    assert.ok(search.filterItems(items, '4.0*150*75', {}).length >= 1)
    assert.ok(search.filterItems(items, '钢筋混凝土', {}).length >= 5)
  })
})
