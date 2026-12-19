var { describe, it, beforeEach } = require('node:test')
var assert = require('node:assert')

var wxm = require('./wx-mock.js')
wxm.setup()

var pageModule = require('../pages/standard-items/standard-items.js')
var pageDef = pageModule.pageDef

function createPageContext(def) {
  var ctx = { data: {} }
  for (var key in def.data) {
    if (def.data.hasOwnProperty(key)) {
      var val = def.data[key]
      ctx.data[key] = val && typeof val === 'object'
        ? JSON.parse(JSON.stringify(val))
        : val
    }
  }
  ctx.setData = function (obj) {
    for (var k in obj) {
      if (!obj.hasOwnProperty(k)) continue
      var m = k.match(/^categories\[(\d+)\]\.items\[(\d+)\]\._inCart$/)
      if (m) {
        this.data.categories[Number(m[1])].items[Number(m[2])]._inCart = obj[k]
      } else {
        this.data[k] = obj[k]
      }
    }
  }
  for (var name in def) {
    if (typeof def[name] === 'function') {
      ctx[name] = def[name].bind(ctx)
    }
  }
  return ctx
}

function findItem(ctx, name, spec) {
  for (var i = 0; i < ctx.data.categories.length; i++) {
    var items = ctx.data.categories[i].items
    for (var j = 0; j < items.length; j++) {
      if (items[j].name === name && (spec === undefined || items[j].spec === spec)) {
        return items[j]
      }
    }
  }
  return null
}

describe('standard-items 页面', function () {
  var pageCtx

  beforeEach(function () {
    wxm.resetStorage()
    pageCtx = createPageContext(pageDef)
    pageCtx.onLoad({ id: '2020' })
  })

  it('加载 2020 标准后为每个项目生成唯一 key 和正确 calcId', function () {
    var seenKeys = {}
    var total = 0
    pageCtx.data.categories.forEach(function (cat) {
      cat.items.forEach(function (item) {
        total++
        assert.ok(item._key, '缺少 _key: ' + item.name)
        assert.ok(!seenKeys[item._key], '重复 _key: ' + item._key)
        seenKeys[item._key] = true
        assert.ok(item._calcId, '缺少 _calcId: ' + item.name + ' | ' + item.spec)
      })
    })
    assert.strictEqual(total, 176)
    assert.strictEqual(pageCtx.data.standardItemCount, 176)
  })

  it('同名多规格项目关联到各自正确的计算器项目', function () {
    assert.strictEqual(findItem(pageCtx, '单面波形梁钢护栏Gr-SB-2E(立柱)', '')._calcId, 'gr-sb-post')
    assert.strictEqual(findItem(pageCtx, 'ETC门架钢结构(3+1)', '')._calcId, 'etc-gantry-3')
    assert.strictEqual(findItem(pageCtx, '通信光缆38芯', '')._calcId, 'fiber-38')
    assert.strictEqual(findItem(pageCtx, '可导向防撞垫 TA级', '')._calcId, 'crash-cushion-ta')

    var foundation = findItem(pageCtx, '声屏障基础', '')
    assert.strictEqual(foundation.unit, '立方米')
    assert.strictEqual(foundation._calcId, 'noise-foundation')

    assert.strictEqual(findItem(pageCtx, '一体化摄像机', '')._calcId, 'integrated-camera')
    var weightCtrl = findItem(pageCtx, '称重控制器', '带称重板')
    assert.ok(weightCtrl)
    assert.strictEqual(weightCtrl._calcId, 'weight-ctrl-v2')
  })

  it('从标准详情添加项目后写入正确 ID，并同步 _inCart 状态', function () {
    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'gr-sb-post': 1 })
    assert.strictEqual(findItem(pageCtx, '单面波形梁钢护栏Gr-SB-2E(立柱)', '')._inCart, true)
    assert.strictEqual(wxm.getStorageSync('usage_count')['gr-sb-post'], 1)

    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], undefined)
    assert.strictEqual(findItem(pageCtx, '单面波形梁钢护栏Gr-SB-2E(立柱)', '')._inCart, false)
  })

  it('onShow 根据购物车刷新选中状态', function () {
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': 2 })
    pageCtx.onShow()
    assert.strictEqual(findItem(pageCtx, '通信光缆38芯', '')._inCart, true)
    assert.strictEqual(findItem(pageCtx, '通信光缆48芯', '')._inCart, false)
    assert.strictEqual(pageCtx.data.cartCount, 1)
  })

  it('标准内搜索定位项目并同步添加状态', function () {
    pageCtx.onSearchInput({ detail: { value: '光缆 38' } })
    assert.strictEqual(pageCtx.data.isSearching, true)
    assert.strictEqual(pageCtx.data.searchResults[0]._calcId, 'fiber-38')

    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'fiber-38' } } })
    assert.strictEqual(wxm.getStorageSync('current_cart')['fiber-38'], 1)
    assert.strictEqual(pageCtx.data.searchResults[0]._inCart, true)
    assert.strictEqual(pageCtx.data.cartCount, 1)
    assert.strictEqual(findItem(pageCtx, '通信光缆38芯', '')._inCart, true)

    pageCtx.onClearStandardSearch()
    assert.strictEqual(pageCtx.data.isSearching, false)
    assert.strictEqual(pageCtx.data.searchKeyword, '')
  })

  it('从标准页移除项目后支持撤销', function () {
    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], undefined)
    assert.strictEqual(pageCtx.data.undoVisible, true)
    assert.strictEqual(pageCtx.data.cartCount, 0)

    pageCtx.onUndoRemove()
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], 1)
    assert.strictEqual(findItem(pageCtx, '单面波形梁钢护栏Gr-SB-2E(立柱)', '')._inCart, true)
    assert.strictEqual(pageCtx.data.cartCount, 1)
    assert.strictEqual(pageCtx.data.undoVisible, false)
  })

  it('从标准页移除项目时清理自定义单价，撤销后恢复', function () {
    wxm.setStorageSyncValue('current_cart', { 'gr-sb-post': 1 })
    wxm.setStorageSyncValue('custom_prices', { 'gr-sb-post': 123, 'other-item': 456 })
    pageCtx.onShow()

    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], undefined)
    assert.strictEqual(wxm.getStorageSync('custom_prices')['gr-sb-post'], undefined)
    assert.strictEqual(wxm.getStorageSync('custom_prices')['other-item'], 456)

    pageCtx.onUndoRemove()
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], 1)
    assert.strictEqual(wxm.getStorageSync('custom_prices')['gr-sb-post'], 123)
  })

  it('撤销写入失败时保留撤销入口，恢复后可重试', function () {
    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    assert.strictEqual(pageCtx.data.undoVisible, true)

    wxm.setStorageError(true)
    pageCtx.onUndoRemove()
    wxm.setStorageError(false)
    assert.strictEqual(pageCtx.data.undoVisible, true)
    assert.ok(pageCtx._undoSnapshot)
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], undefined)

    pageCtx.onUndoRemove()
    assert.strictEqual(wxm.getStorageSync('current_cart')['gr-sb-post'], 1)
    assert.strictEqual(pageCtx.data.undoVisible, false)
  })

  it('读取购物车时忽略非法数量字符串', function () {
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': '2abc', 'fiber-48': '2', 'ghost-item': 1 })
    pageCtx.onShow()
    assert.strictEqual(findItem(pageCtx, '通信光缆38芯', '')._inCart, false)
    assert.strictEqual(findItem(pageCtx, '通信光缆48芯', '')._inCart, true)
    assert.strictEqual(pageCtx.data.cartCount, 1)
  })

  it('storage 失败时不抛异常且不更新选中状态', function () {
    wxm.setStorageError(true)
    assert.doesNotThrow(function () {
      pageCtx.onAddItem({ currentTarget: { dataset: { calcId: 'gr-sb-post' } } })
    })
    wxm.setStorageError(false)
    assert.strictEqual(findItem(pageCtx, '单面波形梁钢护栏Gr-SB-2E(立柱)', '')._inCart, false)
  })
})
