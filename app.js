function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function ensureStorage(key, isValid, fallback) {
  try {
    var value = wx.getStorageSync(key)
    if (!isValid(value)) {
      wx.setStorageSync(key, fallback)
    }
  } catch (e) {
    // 启动阶段存储异常不应阻断小程序启动
  }
}

var appDef = {
  onLaunch: function () {
    ensureStorage('usage_count', isPlainObject, {})
    ensureStorage('calc_history', Array.isArray, [])
  }
}

App(appDef)
module.exports = { appDef: appDef }
