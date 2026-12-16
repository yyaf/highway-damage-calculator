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
})
