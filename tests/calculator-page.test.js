var { describe, it, beforeEach } = require('node:test')
var assert = require('node:assert')

var wxm = require('./wx-mock.js')
wxm.setup()

var calc = require('../utils/calculator.js')

// 在 require 页面文件之前需要先 mock Page/App（已在 wx-mock.js 中）
var calcPageModule = require('../pages/calculator/calculator.js')
var pageDef = calcPageModule.pageDef

// 创建可测试的页面上下文
function createPageContext(pagedef) {
  var ctx = {
    data: {}
  }
  // 深拷贝初始 data
  for (var key in pagedef.data) {
    if (pagedef.data.hasOwnProperty(key)) {
      var val = pagedef.data[key]
      if (typeof val === 'object' && val !== null) {
        ctx.data[key] = JSON.parse(JSON.stringify(val))
      } else {
        ctx.data[key] = val
      }
    }
  }
  // 模拟 setData
  ctx.setData = function (obj) {
    for (var k in obj) {
      if (obj.hasOwnProperty(k)) {
        this.data[k] = obj[k]
      }
    }
  }
  // 绑定所有方法到 ctx
  for (var key in pagedef) {
    if (typeof pagedef[key] === 'function') {
      ctx[key] = pagedef[key].bind(ctx)
    }
  }
  return ctx
}

// 构建 priceMap（页面 onLoad 中会执行，但测试中我们手动准备）
var priceMap = calc.buildPriceMap()

describe('calculator page 状态管理', function () {
  var pageCtx

  beforeEach(function () {
    wxm.resetStorage()
    pageCtx = createPageContext(pageDef)
    pageCtx.data.priceMap = priceMap
  })

  describe('refreshSelected() — 汇总计算', function () {
    it('空购物车：total=0, selectedCount=0, selectedList=[]', function () {
      pageCtx.data.cart = {}
      pageCtx.data.customPrices = {}
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.total, 0)
      assert.strictEqual(pageCtx.data.selectedCount, 0)
      assert.deepStrictEqual(pageCtx.data.selectedList, [])
    })

    it('单项：total 和 totalChinese 正确', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.total, 2120)
      assert.strictEqual(pageCtx.data.selectedCount, 1)
      assert.strictEqual(pageCtx.data.selectedList.length, 1)
      assert.ok(pageCtx.data.totalChinese.length > 0)
      assert.strictEqual(pageCtx.data.selectedList[0].id, 'tri-130-high')
      assert.strictEqual(pageCtx.data.selectedList[0].quantity, 1)
    })

    it('多项：total 为各项 subtotal 之和', function () {
      pageCtx.data.cart = { 'tri-130-high': 2, 'tri-130-eng': 1 }
      pageCtx.refreshSelected()
      // tri-130-high: 2120*2=4240, tri-130-eng: 1150*1=1150
      assert.strictEqual(pageCtx.data.total, 5390)
      assert.strictEqual(pageCtx.data.selectedCount, 2)
      assert.strictEqual(pageCtx.data.selectedList.length, 2)
    })

    it('customPrices 影响 total', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      pageCtx.data.customPrices = { 'tri-130-high': 1000 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.total, 2000)
      assert.strictEqual(pageCtx.data.selectedList[0].effectivePrice, 1000)
    })

    it('qty=0 项目被排除', function () {
      pageCtx.data.cart = { 'tri-130-high': 1, 'tri-130-eng': 0 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.selectedCount, 1)
      assert.strictEqual(pageCtx.data.selectedList.length, 1)
    })

    it('不存在的 itemId 会被清理，不计入 count', function () {
      pageCtx.data.cart = { 'tri-130-high': 1, 'non-existent': 5 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.selectedCount, 1)
      assert.strictEqual(pageCtx.data.selectedList.length, 1)
      assert.deepStrictEqual(pageCtx.data.cart, { 'tri-130-high': 1 })
    })

    it('totalChinese 为中文大写金额', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      // 2120 → 贰仟壹佰贰拾元整
      assert.ok(pageCtx.data.totalChinese.indexOf('贰') !== -1)
      assert.ok(pageCtx.data.totalChinese.indexOf('元') !== -1)
    })
  })

  describe('onLoad / onShow — 恢复本地状态', function () {
    it('onLoad 恢复有效购物车和自定义单价，并清理失效项目', function () {
      wxm.setStorageSyncValue('current_cart', { 'tri-130-high': 2, 'ghost-item': 5 })
      wxm.setStorageSyncValue('custom_prices', { 'tri-130-high': 1000 })
      pageCtx.onLoad()
      assert.deepStrictEqual(pageCtx.data.cart, { 'tri-130-high': 2 })
      assert.strictEqual(pageCtx.data.total, 2000)
      assert.strictEqual(pageCtx.data.selectedCount, 1)
      assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'tri-130-high': 2 })
    })

    it('onShow 从标准页返回后同步购物车', function () {
      wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1, 'ghost-item': 2 })
      pageCtx.onShow()
      assert.strictEqual(pageCtx.data.selectedCount, 1)
      assert.strictEqual(pageCtx.data.selectedList[0].id, 'fiber-38')
      assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })
    })
  })

  describe('saveCart() / saveCustomPrices() — 持久化', function () {
    it('saveCart 写入 storage', function () {
      pageCtx.data.cart = { 'tri-130-high': 3 }
      pageCtx.saveCart()
      var saved = wxm.getStorageSync('current_cart')
      assert.deepStrictEqual(saved, { 'tri-130-high': 3 })
    })

    it('saveCustomPrices 写入 storage', function () {
      pageCtx.data.customPrices = { 'tri-130-high': 500 }
      pageCtx.saveCustomPrices()
      var saved = wxm.getStorageSync('custom_prices')
      assert.deepStrictEqual(saved, { 'tri-130-high': 500 })
    })

    it('saveCart storage 写入失败时不抛异常', function () {
      wxm.setStorageError(true)
      assert.doesNotThrow(function () { pageCtx.saveCart() })
    })

    it('saveCustomPrices storage 写入失败时不抛异常', function () {
      wxm.setStorageError(true)
      assert.doesNotThrow(function () { pageCtx.saveCustomPrices() })
    })
  })

  describe('onIncrease / onDecrease — 购物车操作', function () {
    it('onIncrease 增加数量', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onIncrease(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 2)
    })

    it('onIncrease 从空 cart 添加新项目', function () {
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onIncrease(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
    })

    it('onIncrease 后 storage 同步更新', function () {
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onIncrease(mockEvent)
      var saved = wxm.getStorageSync('current_cart')
      assert.strictEqual(saved['tri-130-high'], 1)
    })

    it('onIncrease 不直接修改原 cart 对象', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var original = pageCtx.data.cart
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onIncrease(mockEvent)
      assert.strictEqual(original['tri-130-high'], 1)
      assert.notStrictEqual(pageCtx.data.cart, original)
    })

    it('onDecrease 减少数量', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onDecrease(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
    })

    it('onDecrease 到 0 时删除 key', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onDecrease(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], undefined)
      assert.strictEqual('tri-130-high' in pageCtx.data.cart, false)
    })

    it('onDecrease 不直接修改原 cart 对象', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      var original = pageCtx.data.cart
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onDecrease(mockEvent)
      assert.strictEqual(original['tri-130-high'], 2)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
    })
  })

  describe('onRemoveItem — 直接删除（Bug 1 修复）', function () {
    it('onRemoveItem 完全删除项目', function () {
      pageCtx.data.cart = { 'tri-130-high': 2, 'tri-130-eng': 1 }
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onRemoveItem(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], undefined)
      assert.strictEqual('tri-130-high' in pageCtx.data.cart, false)
      assert.strictEqual(pageCtx.data.cart['tri-130-eng'], 1) // 其他项目不受影响
    })

    it('onRemoveItem 后 storage 同步更新', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onRemoveItem(mockEvent)
      var saved = wxm.getStorageSync('current_cart')
      assert.deepStrictEqual(saved, {})
    })

    it('onRemoveItem 删除不存在的项目不抛异常', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = { currentTarget: { dataset: { id: 'not-exist' } } }
      assert.doesNotThrow(function () { pageCtx.onRemoveItem(mockEvent) })
    })

    it('onRemoveItem 不直接 mutate this.data.cart（Bug 1 修复验证）', function () {
      pageCtx.data.cart = { 'tri-130-high': 2, 'tri-130-eng': 1 }
      var originalCart = pageCtx.data.cart
      var mockEvent = { currentTarget: { dataset: { id: 'tri-130-high' } } }
      pageCtx.onRemoveItem(mockEvent)
      // 验证原始 cart 未被修改（即 onRemoveItem 使用了 Object.assign 浅拷贝）
      assert.strictEqual(originalCart['tri-130-high'], 2,
        '原始 cart 对象不应被 mutate，但 tri-130-high 被删除了')
    })
  })

  describe('onClearAll — 清空全部（Bug 3 修复）', function () {
    it('onClearAll 清空后 cart 和 customPrices 均为空', function () {
      // 直接测试内部逻辑（绕过 showModal）
      pageCtx.data.cart = { 'tri-130-high': 2 }
      pageCtx.data.customPrices = { 'tri-130-high': 500 }
      pageCtx.setData({ cart: {}, customPrices: {} })
      pageCtx.refreshSelected()
      pageCtx.saveCart()
      pageCtx.saveCustomPrices()

      assert.strictEqual(pageCtx.data.total, 0)
      assert.strictEqual(pageCtx.data.selectedCount, 0)
      assert.deepStrictEqual(pageCtx.data.cart, {})
      assert.deepStrictEqual(pageCtx.data.customPrices, {})

      var savedCart = wxm.getStorageSync('current_cart')
      var savedPrices = wxm.getStorageSync('custom_prices')
      assert.deepStrictEqual(savedCart, {})
      assert.deepStrictEqual(savedPrices, {})
    })
  })

  describe('onEndEditQty / onCancelEdit — 数量编辑', function () {
    it('onEndEditQty 合法数量正确更新', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '5' }
      }
      pageCtx.onEndEditQty(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 5)
      assert.strictEqual(pageCtx.data.editingId, '')
    })

    it('onEndEditQty 非法值保持原数量并退出编辑', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: 'abc' }
      }
      pageCtx.onEndEditQty(mockEvent)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
      assert.strictEqual(pageCtx.data.editingId, '')
    })

    it('onCancelEdit 保存当前编辑数量值', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.data.editingId = 'tri-130-high'
      pageCtx.data.editingValue = 10
      pageCtx.onCancelEdit()
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 10)
      assert.strictEqual(pageCtx.data.editingId, '')
    })

    it('onCancelEdit 保留正在编辑的单价', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.data.customPrices = {}
      pageCtx.data.editingPriceId = 'tri-130-high'
      pageCtx.data.editingPriceValue = 500
      pageCtx.onCancelEdit()
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 500)
      assert.strictEqual(pageCtx.data.editingPriceId, '')
    })

    it('打开数量编辑后直接点空白应保留原数量，不能误删', function () {
      pageCtx.data.cart = { 'tri-130-high': 5 }
      pageCtx.refreshSelected()
      pageCtx.onStartEditQty({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.editingValue, 5)
      pageCtx.onCancelEdit()
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 5)
      assert.strictEqual(pageCtx.data.editingId, '')
      assert.strictEqual(pageCtx.data.editingValue, 0)
    })

    it('从一个数量编辑切换到另一个项目时保存前一项', function () {
      pageCtx.data.cart = { 'tri-130-high': 1, 'tri-130-eng': 1 }
      pageCtx.refreshSelected()
      pageCtx.onStartEditQty({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      pageCtx.onEditQtyInput({ detail: { value: '4' } })
      pageCtx.onStartEditQty({ currentTarget: { dataset: { id: 'tri-130-eng' } } })
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 4)
      assert.strictEqual(pageCtx.data.editingId, 'tri-130-eng')
      assert.strictEqual(pageCtx.data.editingValue, 1)
    })
  })

  describe('customPrices — 自定义单价编辑', function () {
    it('设置自定义单价后 effectivePrice 反映新价格', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '1000' }
      }
      pageCtx.onEndEditPrice(mockEvent)
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 1000)
      // refreshSelected 已被调用
      assert.strictEqual(pageCtx.data.selectedList[0].effectivePrice, 1000)
      assert.strictEqual(pageCtx.data.selectedList[0].subtotal, 2000)
    })

    it('价格<=0 时删除自定义价格', function () {
      pageCtx.data.customPrices = { 'tri-130-high': 500 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '0' }
      }
      pageCtx.onEndEditPrice(mockEvent)
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], undefined)
    })

    it('自定义单价按分四舍五入，合计避免浮点尾差', function () {
      pageCtx.data.cart = { 'tri-130-high': 3 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '0.1' }
      }
      pageCtx.onEndEditPrice(mockEvent)
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 0.1)
      assert.strictEqual(pageCtx.data.total, 0.3)
      assert.strictEqual(pageCtx.data.selectedList[0].subtotal, 0.3)
      assert.strictEqual(pageCtx.data.totalChinese, '零元叁角整')
    })

    it('编辑单价输入 1.005 保存为 1.01', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      var mockEvent = {
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '1.005' }
      }
      pageCtx.onEndEditPrice(mockEvent)
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 1.01)
      assert.strictEqual(pageCtx.data.total, 1.01)
      assert.strictEqual(pageCtx.data.totalChinese, '壹元零壹分')
    })
  })

  describe('onCopyReport — 复制报告', function () {
    it('空购物车时提示请先选择', function () {
      // showToast 会在 wx mock 中无操作，只验证不抛异常
      assert.doesNotThrow(function () { pageCtx.onCopyReport() })
    })

    it('有项目时调用 setClipboardData', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      // setClipboardData 在 mock 中会调用 success 回调
      assert.doesNotThrow(function () { pageCtx.onCopyReport() })
      // 验证历史记录被保存
      var savedHistory = wxm.getStorageSync('calc_history')
      assert.ok(savedHistory, '历史记录应被保存')
      assert.strictEqual(savedHistory.length, 1)
    })

    it('连续两次复制相同购物车只生成一条历史记录', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      pageCtx.onCopyReport()
      pageCtx.onCopyReport()
      var savedHistory = wxm.getStorageSync('calc_history')
      assert.ok(savedHistory, '历史记录应被保存')
      assert.strictEqual(savedHistory.length, 1, '重复复制不应生成多条记录')
    })

    it('更改购物车后再复制会创建新记录', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      pageCtx.onCopyReport()

      pageCtx.data.cart = { 'tri-130-high': 2 }
      pageCtx.refreshSelected()
      pageCtx.onCopyReport()

      var savedHistory = wxm.getStorageSync('calc_history')
      assert.strictEqual(savedHistory.length, 2, '不同购物车应各自生成一条记录')
    })
  })

  describe('搜索 — 模糊匹配与使用频次', function () {
    it('onSearchInput 支持不连续关键词', function () {
      pageCtx.onSearchInput({ detail: { value: '反光牌' } })
      assert.ok(pageCtx.data.dropdownItems.length > 0)
      assert.ok(pageCtx.data.dropdownItems.some(function (item) {
        return item.name === '三角形反光标志牌'
      }))
      assert.strictEqual(pageCtx.data.displayCount, pageCtx.data.dropdownItems.length)
    })

    it('onSearchInput 支持多关键词并定位到正确规格', function () {
      pageCtx.onSearchInput({ detail: { value: '2020 光缆 38' } })
      assert.ok(pageCtx.data.dropdownItems.length > 0)
      assert.strictEqual(pageCtx.data.dropdownItems[0].id, 'fiber-38')
      assert.ok(pageCtx.data.dropdownHeaderText.indexOf('按相关度排序') !== -1)
    })

    it('onSearchInput 保留输入中的空格，便于连续输入多个关键词', function () {
      pageCtx.onSearchInput({ detail: { value: '2020 ' } })
      assert.strictEqual(pageCtx.data.searchKeyword, '2020 ')
      assert.ok(pageCtx.data.dropdownItems.length > 0)
    })

    it('openDropdown 在空关键词时按使用频次排序', function () {
      wxm.setStorageSyncValue('usage_count', { 'fiber-4': 99 })
      pageCtx.openDropdown()
      assert.strictEqual(pageCtx.data.dropdownItems.length, 20)
      assert.strictEqual(pageCtx.data.dropdownItems[0].id, 'fiber-4')
      assert.ok(pageCtx.data.dropdownHeaderText.indexOf('常用项目') !== -1)
    })

    it('onSearchInput 清空关键词后恢复常用项目列表', function () {
      pageCtx.onSearchInput({ detail: { value: '光缆' } })
      assert.ok(pageCtx.data.dropdownItems.length < 282)
      pageCtx.onSearchInput({ detail: { value: '' } })
      assert.strictEqual(pageCtx.data.dropdownItems.length, 20)
      assert.strictEqual(pageCtx.data.displayCount, 20)
    })

    it('分类筛选展示该分类全部项目', function () {
      pageCtx.onCategoryFilterTap({ currentTarget: { dataset: { id: 'etc-gantry' } } })
      assert.strictEqual(pageCtx.data.activeCategoryId, 'etc-gantry')
      assert.ok(pageCtx.data.dropdownItems.length > 20)
      pageCtx.data.dropdownItems.forEach(function (item) {
        assert.strictEqual(item.categoryId, 'etc-gantry')
      })
      assert.ok(pageCtx.data.dropdownHeaderText.indexOf('ETC门架及防雷通信系统') !== -1)
    })

    it('onClearSearch 清空关键词并恢复常用项目', function () {
      pageCtx.onSearchInput({ detail: { value: '光缆' } })
      pageCtx.onClearSearch()
      assert.strictEqual(pageCtx.data.searchKeyword, '')
      assert.strictEqual(pageCtx.data.inputFocus, true)
      assert.strictEqual(pageCtx.data.dropdownItems.length, 20)
    })

    it('onEmptyCta 打开浮层并聚焦搜索框', function () {
      pageCtx.onEmptyCta()
      assert.strictEqual(pageCtx.data.showDropdown, true)
      assert.strictEqual(pageCtx.data.inputFocus, true)
    })

    it('onQuickAdd 连续添加时保持浮层打开', function () {
      pageCtx.openDropdown()
      pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'fiber-38' } } })
      assert.strictEqual(pageCtx.data.showDropdown, true)
      assert.strictEqual(pageCtx.data.cart['fiber-38'], 1)
      pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'fiber-28' } } })
      assert.strictEqual(pageCtx.data.cart['fiber-28'], 1)
      assert.strictEqual(pageCtx.data.selectedCount, 2)
    })

    it('搜索同名项目不合并，按 1998 → 2020 展示顺序排列且不使用优先标签', function () {
      pageCtx.onSearchInput({ detail: { value: '钢管反光示警桩' } })
      var items = pageCtx.data.dropdownItems
      var ids = items.map(function (item) { return item.id })
      assert.ok(ids.indexOf('warn-post-89-1998') !== -1)
      assert.ok(ids.indexOf('warn-post-89-2020') !== -1)
      assert.ok(items.length >= 4, '应保留多个标准的独立项目')

      var last1998 = -1
      var first2020 = -1
      items.forEach(function (item, index) {
        if (item.source === '1998') last1998 = index
        if (item.source === '2020' && first2020 === -1) first2020 = index
      })
      assert.ok(last1998 !== -1 && first2020 !== -1)
      assert.ok(last1998 < first2020, '1998 项目应全部排在 2020 项目之前')
      assert.strictEqual(items[0].source, '1998')
      assert.ok(items.every(function (item) { return !item.priorityLabel }), '不应再显示“优先”标签')
    })

    it('关键词搜索同等相关度下，使用频次高的项目优先显示', function () {
      wxm.setStorageSyncValue('usage_count', { 'warn-post-89-2020': 10 })
      pageCtx.onSearchInput({ detail: { value: '钢管反光示警桩' } })
      assert.strictEqual(pageCtx.data.dropdownItems[0].id, 'warn-post-89-2020')
      assert.strictEqual(pageCtx.data.dropdownItems[1].source, '1998')
    })

    it('分类浏览按 1998 → 1999 → 2020 顺序展示', function () {
      pageCtx.onCategoryFilterTap({ currentTarget: { dataset: { id: 'pavement' } } })
      var priorities = pageCtx.data.dropdownItems.map(function (item) { return item.priority })
      assert.ok(priorities.indexOf(0) !== -1)
      assert.ok(priorities.indexOf(1) !== -1)
      assert.ok(priorities.indexOf(2) !== -1)
      assert.deepStrictEqual(priorities, priorities.slice().sort(function (a, b) { return a - b }))
    })

    it('不新增合同价分类，继续使用按实计算机制', function () {
      assert.strictEqual(pageCtx.data.categoryFilters.length, 16)
      assert.ok(!pageCtx.data.categoryFilters.some(function (f) { return f.id === 'contract' }))
    })
  })

  describe('按实计算提醒与复制确认', function () {
    it('refreshSelected 统计待填写单价项目', function () {
      pageCtx.data.cart = { 'post-gantry': 1 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.incompleteCount, 1)
      assert.strictEqual(pageCtx.data.total, 0)

      pageCtx.data.customPrices = { 'post-gantry': 300 }
      pageCtx.refreshSelected()
      assert.strictEqual(pageCtx.data.incompleteCount, 0)
      assert.strictEqual(pageCtx.data.total, 300)
    })

    it('复制清单时提示未填写单价，取消后定位到待填写项目', function () {
      var originalShowModal = wx.showModal
      var modalOptions = null
      wx.showModal = function (opts) { modalOptions = opts }
      try {
        pageCtx.data.cart = { 'post-gantry': 1 }
        pageCtx.refreshSelected()
        pageCtx.onCopyReport()
        assert.ok(modalOptions)
        assert.strictEqual(modalOptions.title, '还有项目未填写单价')
        assert.strictEqual(wxm.getStorageSync('calc_history'), undefined)

        modalOptions.success({ confirm: false, cancel: true })
        assert.strictEqual(pageCtx.data.editingPriceId, 'post-gantry')

        pageCtx.onCopyReport()
        modalOptions.success({ confirm: true })
        assert.strictEqual(wxm.getStorageSync('calc_history').length, 1)
      } finally {
        wx.showModal = originalShowModal
      }
    })
  })

  describe('撤销操作', function () {
    it('删除项目后可以撤销恢复', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.data.customPrices = { 'tri-130-high': 1000 }
      pageCtx.refreshSelected()
      pageCtx.onRemoveItem({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.selectedCount, 0)
      assert.strictEqual(pageCtx.data.undoVisible, true)
      assert.ok(pageCtx.data.undoText.indexOf('三角形反光标志牌') !== -1)

      pageCtx.onUndoRemove()
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 1000)
      assert.strictEqual(pageCtx.data.undoVisible, false)
    })

    it('数量减到 0 时出现撤销栏，2 减到 1 不出现', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      pageCtx.refreshSelected()
      pageCtx.onDecrease({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.undoVisible, false)

      pageCtx.onDecrease({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.undoVisible, true)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], undefined)
    })

    it('执行新操作后旧撤销快照失效', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      pageCtx.onRemoveItem({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.undoVisible, true)

      pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'fiber-38' } } })
      assert.strictEqual(pageCtx.data.undoVisible, false)
      pageCtx.onUndoRemove()
      assert.strictEqual(pageCtx.data.cart['fiber-38'], 1)
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], undefined)
    })

    it('清空全部后可以撤销恢复', function () {
      var originalShowModal = wx.showModal
      var modalOptions = null
      wx.showModal = function (opts) { modalOptions = opts }
      try {
        pageCtx.data.cart = { 'tri-130-high': 1, 'fiber-38': 2 }
        pageCtx.data.customPrices = { 'tri-130-high': 1000 }
        pageCtx.refreshSelected()
        pageCtx.onClearAll()
        modalOptions.success({ confirm: true })
        assert.deepStrictEqual(pageCtx.data.cart, {})
        assert.strictEqual(pageCtx.data.undoVisible, true)

        pageCtx.onUndoRemove()
        assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
        assert.strictEqual(pageCtx.data.cart['fiber-38'], 2)
        assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 1000)
      } finally {
        wx.showModal = originalShowModal
      }
    })

    it('跨页修改购物车后旧撤销快照失效', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      pageCtx.onRemoveItem({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.undoVisible, true)

      wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1 })
      pageCtx.onShow()
      assert.strictEqual(pageCtx.data.undoVisible, false)

      pageCtx.onUndoRemove()
      assert.deepStrictEqual(pageCtx.data.cart, { 'fiber-38': 1 })
    })
  })

  describe('输入边界与自定义单价生命周期', function () {
    it('达到数量上限后快捷添加不再增加', function () {
      pageCtx.data.cart = { 'tri-130-high': calc.MAX_QUANTITY }
      pageCtx.onQuickAdd({ currentTarget: { dataset: { id: 'tri-130-high' } } })
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], calc.MAX_QUANTITY)
    })

    it('移除项目会清理自定义单价，撤销后恢复', function () {
      pageCtx.data.cart = { 'post-gantry': 1 }
      pageCtx.data.customPrices = { 'post-gantry': 300 }
      pageCtx.refreshSelected()
      pageCtx.onRemoveItem({ currentTarget: { dataset: { id: 'post-gantry' } } })
      assert.deepStrictEqual(pageCtx.data.customPrices, {})
      assert.deepStrictEqual(wxm.getStorageSync('custom_prices'), {})

      pageCtx.onUndoRemove()
      assert.strictEqual(pageCtx.data.cart['post-gantry'], 1)
      assert.strictEqual(pageCtx.data.customPrices['post-gantry'], 300)
      assert.strictEqual(wxm.getStorageSync('custom_prices')['post-gantry'], 300)
    })

    it('非法自定义单价不覆盖原有有效单价', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.data.customPrices = { 'tri-130-high': 500 }
      pageCtx.refreshSelected()
      pageCtx.onEndEditPrice({
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: 'abc' }
      })
      assert.strictEqual(pageCtx.data.customPrices['tri-130-high'], 500)
      assert.strictEqual(pageCtx.data.editingPriceId, '')
    })

    it('超大数量输入不会删除项目', function () {
      pageCtx.data.cart = { 'tri-130-high': 1 }
      pageCtx.refreshSelected()
      pageCtx.onEndEditQty({
        currentTarget: { dataset: { id: 'tri-130-high' } },
        detail: { value: '10000000000000000' }
      })
      assert.strictEqual(pageCtx.data.cart['tri-130-high'], 1)
    })

    it('复制清单时保存带版本号的项目快照', function () {
      pageCtx.data.cart = { 'tri-130-high': 2 }
      pageCtx.data.customPrices = { 'tri-130-high': 1000 }
      pageCtx.refreshSelected()
      pageCtx.onCopyReport()
      var record = wxm.getStorageSync('calc_history')[0]
      assert.strictEqual(record.schemaVersion, 2)
      assert.strictEqual(record.items.length, 1)
      assert.strictEqual(record.items[0].id, 'tri-130-high')
      assert.strictEqual(record.items[0].effectivePrice, 1000)
      assert.strictEqual(record.items[0].subtotal, 2000)
    })
  })

  describe('TabBar 数量角标', function () {
    it('refreshSelected 同步计算页选中数量到 TabBar', function () {
      var bar = {
        data: {},
        setData: function (obj) { Object.assign(this.data, obj) }
      }
      pageCtx.getTabBar = function () { return bar }
      pageCtx.data.cart = { 'tri-130-high': 2, 'fiber-38': 1 }
      pageCtx.refreshSelected()
      assert.strictEqual(bar.data.selected, 0)
      assert.strictEqual(bar.data.cartCount, 2)
    })
  })
})
