var { describe, it, beforeEach } = require('node:test')
var assert = require('node:assert')

var wxm = require('./wx-mock.js')
wxm.setup()

var history = require('../utils/history.js')
var pageModule = require('../pages/profile/profile.js')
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
      if (obj.hasOwnProperty(k)) this.data[k] = obj[k]
    }
  }
  for (var name in def) {
    if (typeof def[name] === 'function') {
      ctx[name] = def[name].bind(ctx)
    }
  }
  return ctx
}

describe('profile 页面', function () {
  var pageCtx

  beforeEach(function () {
    wxm.resetStorage()
    pageCtx = createPageContext(pageDef)
  })

  it('点击历史记录先展示详情，不覆盖当前购物车', function () {
    history.saveHistory({ 'tri-130-high': 2 }, 4240, '历史报告', {})
    var record = history.getHistory()[0]
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1 })

    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })
    assert.strictEqual(pageCtx.data.detailVisible, true)
    assert.strictEqual(pageCtx.data.detailItems.length, 1)
    assert.strictEqual(pageCtx.data.detailItems[0].sourceLabel, '38号')
    assert.strictEqual(pageCtx.data.detailTotal, 4240)
    assert.strictEqual(pageCtx.data.detailReport, '历史报告')
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })
  })

  it('详情中复制清单只写剪贴板，不修改购物车', function () {
    history.saveHistory({ 'tri-130-high': 2 }, 4240, '历史报告', {})
    var record = history.getHistory()[0]
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1 })
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalClipboard = wx.setClipboardData
    var copied = ''
    wx.setClipboardData = function (opts) { copied = opts.data }
    try {
      pageCtx.onCopyHistoryDetail()
    } finally {
      wx.setClipboardData = originalClipboard
    }
    assert.strictEqual(copied, '历史报告')
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })
  })

  it('当前购物车非空时，恢复历史清单前需要确认', function () {
    history.saveHistory({ 'tri-130-high': 2 }, 4240, '历史报告', { 'tri-130-high': 2000 })
    var record = history.getHistory()[0]
    wxm.setStorageSyncValue('current_cart', { 'fiber-38': 1 })
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalShowModal = wx.showModal
    var originalSwitchTab = wx.switchTab
    var modalOptions = null
    var switchedUrl = ''
    wx.showModal = function (opts) { modalOptions = opts }
    wx.switchTab = function (opts) { switchedUrl = opts.url }
    try {
      pageCtx.onRestoreHistory()
      assert.ok(modalOptions)
      assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })

      modalOptions.success({ confirm: true })
      assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'tri-130-high': 2 })
      assert.deepStrictEqual(wxm.getStorageSync('custom_prices'), { 'tri-130-high': 2000 })
      assert.strictEqual(wxm.getStorageSync('show_history_toast'), 'restored')
      assert.strictEqual(pageCtx.data.detailVisible, false)
      assert.strictEqual(switchedUrl, '/pages/calculator/calculator')
    } finally {
      wx.showModal = originalShowModal
      wx.switchTab = originalSwitchTab
    }
  })

  it('当前购物车为空时直接恢复历史清单', function () {
    history.saveHistory({ 'fiber-38': 1 }, 19, '历史报告2', {})
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalSwitchTab = wx.switchTab
    var switchedUrl = ''
    wx.switchTab = function (opts) { switchedUrl = opts.url }
    try {
      pageCtx.onRestoreHistory()
    } finally {
      wx.switchTab = originalSwitchTab
    }
    assert.deepStrictEqual(wxm.getStorageSync('current_cart'), { 'fiber-38': 1 })
    assert.strictEqual(switchedUrl, '/pages/calculator/calculator')
  })

  it('功能描述默认折叠，可展开收起', function () {
    assert.strictEqual(pageCtx.data.showFeatures, false)
    pageCtx.onToggleFeatures()
    assert.strictEqual(pageCtx.data.showFeatures, true)
    pageCtx.onToggleFeatures()
    assert.strictEqual(pageCtx.data.showFeatures, false)
  })

  it('onShow 同步 TabBar 选中状态和购物车数量', function () {
    var bar = {
      data: {},
      setData: function (obj) { Object.assign(this.data, obj) }
    }
    pageCtx.getTabBar = function () { return bar }
    wxm.setStorageSyncValue('current_cart', { 'tri-130-high': 1, 'fiber-38': 2 })
    pageCtx.onShow()
    assert.strictEqual(bar.data.selected, 2)
    assert.strictEqual(bar.data.cartCount, 2)
  })

  it('calc_history 损坏时页面不崩溃', function () {
    wxm.setStorageSyncValue('calc_history', 'corrupt')
    assert.doesNotThrow(function () { pageCtx.onShow() })
    assert.deepStrictEqual(pageCtx.data.historyList, [])
  })

  it('旧历史缺少项目快照时展示原合计与报告，并提示无法自动恢复', function () {
    history.saveHistory({ 'warn-post-89': 2 }, 600, '旧版本报告', {})
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    assert.strictEqual(pageCtx.data.detailTotal, 600)
    assert.strictEqual(pageCtx.data.detailReport, '旧版本报告')
    assert.strictEqual(pageCtx.data.detailItems.length, 1)
    assert.strictEqual(pageCtx.data.detailItems[0].legacyMissing, true)
    assert.ok(pageCtx.data.detailNotice.indexOf('旧版本项目') !== -1)

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
      assert.ok(modalOptions)
      assert.strictEqual(modalOptions.title, '无法恢复历史清单')
      assert.strictEqual(modalOptions.showCancel, false)
    } finally {
      wx.showModal = originalShowModal
    }
  })

  it('旧历史报告含自定义单价但未保存单价时阻止恢复', function () {
    history.saveHistory({ 'post-gantry': 1 }, 300, '路产损坏清单：(按实计算) (单价¥300)', {})
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
      assert.ok(modalOptions)
      assert.strictEqual(modalOptions.title, '无法恢复历史清单')
      assert.ok(modalOptions.content.indexOf('自定义单价') !== -1)
    } finally {
      wx.showModal = originalShowModal
    }
  })

  it('旧历史仅保存部分自定义单价时也会阻止恢复', function () {
    history.saveHistory(
      { 'tri-130-high': 1, 'post-gantry': 1 },
      2420,
      '路产损坏清单：(按实计算)(单价¥300)报告',
      { 'tri-130-high': 2120 }
    )
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })
    var issues = pageCtx._getRestoreIssues()
    assert.deepStrictEqual(issues.incomplete, ['post-gantry'])
    assert.strictEqual(issues.lostCustomPrices, true)

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
      assert.ok(modalOptions)
      assert.strictEqual(modalOptions.title, '无法恢复历史清单')
    } finally {
      wx.showModal = originalShowModal
    }
  })

  it('快照标准价变化时在详情提示，并在恢复前再次确认', function () {
    var items = [{
      id: 'tri-130-high',
      name: '三角形反光标志牌',
      spec: '边长130cm 高强级',
      unit: '块',
      source: '1998',
      price: 999,
      effectivePrice: 999,
      quantity: 1,
      subtotal: 999
    }]
    history.saveHistory({ 'tri-130-high': 1 }, 999, '历史报告', {}, items)
    var record = history.getHistory()[0]
    pageCtx.onViewHistory({ currentTarget: { dataset: { id: record.id } } })
    assert.ok(pageCtx.data.detailNotice.indexOf('当前标准价格已变化') !== -1)

    var originalShowModal = wx.showModal
    var modalOptions = null
    wx.showModal = function (opts) { modalOptions = opts }
    try {
      pageCtx.onRestoreHistory()
      assert.ok(modalOptions)
      assert.strictEqual(modalOptions.title, '标准价格已更新')
    } finally {
      wx.showModal = originalShowModal
    }
  })

  it('清空历史写入失败时提示失败且不误报成功', function () {
    history.saveHistory({ 'tri-130-high': 1 }, 2120, '报告')
    var originalShowModal = wx.showModal
    var originalShowToast = wx.showToast
    var toastTitle = ''
    wx.showModal = function (opts) { opts.success({ confirm: true }) }
    wx.showToast = function (opts) { toastTitle = opts.title }
    try {
      wxm.setStorageError(true)
      pageCtx.onClearHistory()
      wxm.setStorageError(false)
    } finally {
      wx.showModal = originalShowModal
      wx.showToast = originalShowToast
    }
    assert.strictEqual(toastTitle, '清空失败')
    assert.strictEqual(history.getHistory().length, 1)
  })
})
