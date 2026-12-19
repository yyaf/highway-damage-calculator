var { describe, it, beforeEach } = require('node:test')
var assert = require('node:assert')

var wxm = require('./wx-mock.js')
wxm.setup()

var appModule = require('../app.js')
var standardsModule = require('../pages/standards/standards.js')
var tabBarModule = require('../custom-tab-bar/index.js')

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

describe('应用外壳与导航', function () {
  beforeEach(function () {
    wxm.resetStorage()
  })

  it('启动时修复非法的 usage_count 和 calc_history', function () {
    wxm.setStorageSyncValue('usage_count', 'corrupt')
    wxm.setStorageSyncValue('calc_history', 'corrupt')
    appModule.appDef.onLaunch()
    assert.deepStrictEqual(wxm.getStorageSync('usage_count'), {})
    assert.deepStrictEqual(wxm.getStorageSync('calc_history'), [])
  })

  it('启动阶段存储异常不阻断应用启动', function () {
    wxm.setStorageError(true)
    assert.doesNotThrow(function () { appModule.appDef.onLaunch() })
    wxm.setStorageError(false)
  })

  it('标准页同步 TabBar 状态并正确跳转详情', function () {
    var pageCtx = createPageContext(standardsModule.pageDef)
    var bar = { data: {}, setData: function (obj) { Object.assign(this.data, obj) } }
    pageCtx.getTabBar = function () { return bar }
    wxm.setStorageSyncValue('current_cart', { 'tri-130-high': 1, 'fiber-38': 2 })
    pageCtx.onShow()
    assert.strictEqual(bar.data.selected, 1)
    assert.strictEqual(bar.data.cartCount, 2)

    var originalNavigateTo = wx.navigateTo
    var target = ''
    wx.navigateTo = function (opts) { target = opts.url }
    try {
      pageCtx.onTapStandard({ currentTarget: { dataset: { id: '2020' } } })
    } finally {
      wx.navigateTo = originalNavigateTo
    }
    assert.strictEqual(target, '/pages/standard-items/standard-items?id=2020')
  })

  it('自定义 TabBar 使用绝对路径切换页面', function () {
    var def = tabBarModule.componentDef
    var ctx = {
      data: { list: def.data.list },
      switchTab: def.methods.switchTab
    }
    var originalSwitchTab = wx.switchTab
    var target = ''
    wx.switchTab = function (opts) { target = opts.url }
    try {
      ctx.switchTab({ currentTarget: { dataset: { index: 1 } } })
    } finally {
      wx.switchTab = originalSwitchTab
    }
    assert.strictEqual(target, '/pages/standards/standards')
  })
})
