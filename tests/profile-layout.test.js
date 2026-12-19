var { describe, it } = require('node:test')
var assert = require('node:assert')
var fs = require('node:fs')
var path = require('node:path')

var profileWxss = fs.readFileSync(
  path.join(__dirname, '..', 'pages', 'profile', 'profile.wxss'),
  'utf8'
)
var profileWxml = fs.readFileSync(
  path.join(__dirname, '..', 'pages', 'profile', 'profile.wxml'),
  'utf8'
)

function getRule(css, selector) {
  var escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  var match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'))
  assert.ok(match, '缺少样式规则：' + selector)
  return match[1]
}

describe('历史清单弹层布局回归', function () {
  it('弹层底部避让自定义 TabBar 与安全区，并限制在可视区域内', function () {
    var panel = getRule(profileWxss, '.history-detail-panel')
    assert.match(panel, /bottom:\s*calc\(112rpx\s*\+\s*env\(safe-area-inset-bottom\)\s*\+\s*24rpx\)/)
    assert.match(panel, /max-height:\s*calc\(100vh\s*-\s*112rpx\s*-\s*env\(safe-area-inset-bottom\)\s*-\s*48rpx\)/)
  })

  it('滚动区使用 border-box，避免左右 padding 叠加默认宽度造成横向裁切', function () {
    var list = getRule(profileWxss, '.detail-list')
    assert.match(list, /width:\s*100%/)
    assert.match(list, /box-sizing:\s*border-box/)
    assert.match(list, /overflow-x:\s*hidden/)
    assert.match(profileWxml, /<scroll-view\s+class="detail-list"\s+scroll-y/)
  })

  it('明细金额、合计和底部操作区在长文本与小屏下不横向溢出', function () {
    assert.match(getRule(profileWxss, '.detail-item'), /box-sizing:\s*border-box/)
    assert.match(getRule(profileWxss, '.detail-item-subtotal'), /max-width:\s*42%/)
    assert.match(getRule(profileWxss, '.detail-total-row'), /box-sizing:\s*border-box/)
    assert.match(getRule(profileWxss, '.detail-actions'), /box-sizing:\s*border-box/)
    assert.match(getRule(profileWxss, '.detail-btn'), /min-width:\s*0/)
  })
})
