var { describe, it } = require('node:test')
var assert = require('node:assert')

var search = require('../utils/search.js')
var prices = require('../data/prices.js')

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

    it('标准展示顺序为 1998 → 1999 → 2020', function () {
      assert.strictEqual(search.getPriority({ source: '1998' }), 0)
      assert.strictEqual(search.getPriority({ source: '1999' }), 1)
      assert.strictEqual(search.getPriority({ source: '2020' }), 2)
      assert.strictEqual(search.getPriority({ source: 'unknown' }), 3)
    })

    it('搜索同等相关项目时，使用频次优先于标准展示顺序', function () {
      var sameItem = [
        { id: 'new', name: '水泥混凝土路面', spec: '', source: '2020' },
        { id: 'old-1999', name: '水泥混凝土路面', spec: '', source: '1999' },
        { id: 'old-1998', name: '水泥混凝土路面', spec: '', source: '1998' }
      ]
      var ranked = search.filterItems(sameItem, '水泥混凝土路面', { new: 99, 'old-1999': 50, 'old-1998': 0 })
      assert.deepStrictEqual(ranked.map(function (x) { return x.id }), ['new', 'old-1999', 'old-1998'])
    })

    it('搜索同等相关且使用频次相同时，按 1998 → 1999 → 2020 排序', function () {
      var sameItem = [
        { id: 'new', name: '水泥混凝土路面', spec: '', source: '2020' },
        { id: 'old-1999', name: '水泥混凝土路面', spec: '', source: '1999' },
        { id: 'old-1998', name: '水泥混凝土路面', spec: '', source: '1998' }
      ]
      var ranked = search.filterItems(sameItem, '水泥混凝土路面', {})
      assert.deepStrictEqual(ranked.map(function (x) { return x.id }), ['old-1998', 'old-1999', 'new'])
    })

    it('分类浏览启用 standardFirst 时，按 1998 → 1999 → 2020 排序', function () {
      var sameCategory = [
        { id: 'new', name: '项目A', source: '2020' },
        { id: 'old-1999', name: '项目B', source: '1999' },
        { id: 'old-1998', name: '项目C', source: '1998' }
      ]
      var ranked = search.filterItems(sameCategory, '', { new: 99, 'old-1998': 0 }, { standardFirst: true })
      assert.deepStrictEqual(ranked.map(function (x) { return x.id }), ['old-1998', 'old-1999', 'new'])
    })

    it('默认常用列表仍以使用频次优先，并以标准展示顺序作为兜底', function () {
      var shared = [
        { id: 'new-used', name: '项目A', source: '2020' },
        { id: 'old-unused', name: '项目B', source: '1998' },
        { id: 'old-used', name: '项目C', source: '1998' }
      ]
      var ranked = search.filterItems(shared, '', { 'new-used': 10, 'old-used': 10 })
      assert.deepStrictEqual(ranked.map(function (x) { return x.id }), ['old-used', 'new-used', 'old-unused'])
    })

    it('标准原文与计算器文本可按统一规范化规则互相搜索', function () {
      var rows = [
        { id: 'cone', name: '锥形交通路标', spec: '高75cm 反光套', source: '2020' },
        { id: 'bridge', name: '砖石护栏(桥)', spec: '', source: '2020' },
        { id: 'post', name: '钢管反光示警桩', spec: 'Ø89mm 3英寸', source: '2020' },
        { id: 'concrete', name: '钢筋砼墙式护栏(桥)', spec: '', source: '2020' },
        { id: 'mesh', name: '焊接网隔离栅', spec: '低碳钢丝4.0×150×75', source: '2020' },
        { id: 'tracked', name: '履带、铁轮车辆行驶公路', spec: '按实计算', source: '1998' }
      ]
      assert.strictEqual(search.filterItems(rows, '高75cm 带反光套', {})[0].id, 'cone')
      assert.strictEqual(search.filterItems(rows, '（桥）', {}).length, 2)
      assert.strictEqual(search.filterItems(rows, 'Φ89', {})[0].id, 'post')
      assert.strictEqual(search.filterItems(rows, '混凝土', {})[0].id, 'concrete')
      assert.strictEqual(search.filterItems(rows, '4.0*150*75', {})[0].id, 'mesh')
      assert.strictEqual(search.filterItems(rows, '履带', {})[0].id, 'tracked')
    })

    it('规范化后仍保留多关键词拆分', function () {
      assert.deepStrictEqual(search.tokenize('高75cm 带反光套'), ['高75cm', '带反光套'])
      var rows = [{ id: 'cone', name: '锥形交通路标', spec: '高75cm 反光套' }]
      assert.strictEqual(search.filterItems(rows, '高75cm 带反光套', {}).length, 1)
      assert.strictEqual(search.filterItems(rows, '高75cm 不存在', {}).length, 0)
    })

    it('真实标准原文可直接在计算器项目集合中搜索到', function () {
      var items = []
      prices.categories.forEach(function (cat) {
        cat.items.forEach(function (item) {
          items.push(Object.assign({}, item, { categoryName: cat.name }))
        })
      })
      assert.ok(search.filterItems(items, '高75cm 带反光套', {}).length >= 2)
      assert.ok(search.filterItems(items, '（桥）', {}).length >= 1)
      assert.ok(search.filterItems(items, 'Φ89', {}).length >= 2)
      assert.ok(search.filterItems(items, '钢筋混凝土', {}).length >= 5)
      assert.ok(search.filterItems(items, '履带', {}).length >= 1)
    })
  })
})
