var { describe, it } = require('node:test')
var assert = require('node:assert')

var search = require('../utils/search.js')

describe('search.js 模糊搜索', function () {

  describe('tokenize / matchToken', function () {
    it('按空白拆分关键词并转小写', function () {
      assert.deepStrictEqual(search.tokenize('  2020   光缆  38  '), ['2020', '光缆', '38'])
      assert.deepStrictEqual(search.tokenize('   '), [])
    })

    it('连续子串得分高于不连续子序列', function () {
      var direct = search.matchToken('三角形反光标志牌', '反光标志')
      var fuzzy = search.matchToken('三角形反光标志牌', '反光牌')
      assert.ok(direct > fuzzy)
      assert.ok(fuzzy > 0)
    })

    it('字符顺序不一致或不存在时返回 -1', function () {
      assert.strictEqual(search.matchToken('三角形反光标志牌', '牌光反'), -1)
      assert.strictEqual(search.matchToken('三角形反光标志牌', '护栏'), -1)
    })
  })

  describe('scoreItem', function () {
    it('空关键词返回 0，所有项目均可通过', function () {
      assert.strictEqual(search.scoreItem({ name: '任意项目' }, ''), 0)
    })

    it('支持名称不连续模糊匹配', function () {
      var item = { name: '三角形反光标志牌', spec: '边长130cm 高强级', source: '1998' }
      assert.ok(search.scoreItem(item, '反光牌') > 0)
    })

    it('支持规格、来源和分类名称匹配', function () {
      var item = {
        name: '通信光缆',
        spec: '48芯',
        source: '2020',
        categoryName: 'ETC门架及防雷通信系统'
      }
      assert.ok(search.scoreItem(item, '48芯') > 0)
      assert.ok(search.scoreItem(item, '352号') > 0)
      assert.ok(search.scoreItem(item, '防雷通信') > 0)
      assert.ok(search.scoreItem(item, '光缆 48芯') > 0)
    })
  })

  describe('filterItems', function () {
    var items = [
      { id: 'sign', name: '三角形反光标志牌', spec: '边长130cm 高强级', source: '1998', categoryName: '标志牌' },
      { id: 'fiber-48', name: '通信光缆', spec: '48芯', source: '2020', categoryName: 'ETC门架及防雷通信系统' },
      { id: 'fiber-38', name: '通信光缆', spec: '38芯', source: '2020', categoryName: 'ETC门架及防雷通信系统' },
      { id: 'etc-3', name: 'ETC门架钢结构', spec: '3+1', source: '2020', categoryName: 'ETC门架及防雷通信系统' },
      { id: 'charge', name: '120kW一体双枪直流快充充电桩', spec: '', source: '2020', categoryName: '充电桩设施' }
    ]

    it('空关键词返回全部，并按使用频次降序、原顺序兜底', function () {
      var result = search.filterItems(items, '', { 'fiber-38': 5, 'sign': 2 })
      assert.deepStrictEqual(result.map(function (x) { return x.id }), ['fiber-38', 'sign', 'fiber-48', 'etc-3', 'charge'])
      assert.strictEqual(items[0].id, 'sign', '不应修改原数组')
    })

    it('多关键词必须全部命中，并能定位到正确芯数', function () {
      var result = search.filterItems(items, '2020 光缆 38', {})
      assert.strictEqual(result.length, 1)
      assert.strictEqual(result[0].id, 'fiber-38')
    })

    it('支持大小写不敏感和来源标签搜索', function () {
      assert.strictEqual(search.filterItems(items, 'etc', {})[0].id, 'etc-3')
      assert.strictEqual(search.filterItems(items, '352号', {}).length, 4)
      assert.strictEqual(search.filterItems(items, '38号', {})[0].id, 'sign')
    })

    it('支持分类名称搜索', function () {
      assert.strictEqual(search.filterItems(items, '充电桩', {})[0].id, 'charge')
    })

    it('相关度优先，相关度相同时使用频次高者优先', function () {
      var sameName = [
        { id: 'low', name: '通信光缆', spec: '48芯', source: '2020' },
        { id: 'high', name: '通信光缆', spec: '48芯', source: '2020' }
      ]
      var ranked = search.filterItems(sameName, '通信光缆', { low: 1, high: 10 })
      assert.strictEqual(ranked[0].id, 'high')

      var relevance = [
        { id: 'fuzzy', name: '三角形反光标志牌', spec: '', source: '1998' },
        { id: 'exact', name: '反光牌', spec: '', source: '1998' }
      ]
      assert.strictEqual(search.filterItems(relevance, '反光牌', { fuzzy: 99, exact: 0 })[0].id, 'exact')
    })

    it('无匹配返回空数组，非数组输入返回空数组', function () {
      assert.deepStrictEqual(search.filterItems(items, '完全不存在', {}), [])
      assert.deepStrictEqual(search.filterItems(null, '光缆', {}), [])
    })
  })
})
