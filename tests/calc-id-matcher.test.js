var { describe, it } = require('node:test')
var assert = require('node:assert')

var matcher = require('../utils/calc-id-matcher.js')
var prices = require('../data/prices.js')

var lookup = matcher.buildLookupStructures()
var idMap = lookup.idMap
var masterList = lookup.masterList
var byId = {}
prices.categories.forEach(function (cat) {
  cat.items.forEach(function (item) { byId[item.id] = item })
})

function findFromStd(stdId, name, spec, price, unit) {
  return matcher.findCalcId(name, spec || '', idMap, masterList, stdId, {
    price: price,
    unit: unit
  })
}

describe('calc-id-matcher.js 标准项目映射', function () {

  describe('buildLookupStructures()', function () {
    it('返回 idMap 和包含完整元数据的 masterList', function () {
      assert.ok(idMap)
      assert.ok(Array.isArray(masterList))
      assert.strictEqual(masterList.length, 282)
      masterList.forEach(function (item) {
        assert.ok(item.id)
        assert.ok(typeof item.name === 'string')
        assert.ok(typeof item.spec === 'string')
        assert.ok(typeof item.source === 'string')
        assert.ok(typeof item.price === 'number')
        assert.ok(typeof item.unit === 'string')
      })
    })

    it('idMap 使用 name|spec|source 格式', function () {
      assert.strictEqual(idMap['三角形反光标志牌|边长130cm 高强级|1998'], 'tri-130-high')
      assert.strictEqual(idMap['钻石级反光标志牌||1999'], 'diamond-ref-sign')
    })
  })

  describe('normalizeTerm() / normalizeText()', function () {
    it('统一砼、钢筋砼和水泥钢筋砼等术语', function () {
      assert.strictEqual(matcher.normalizeTerm('砼护栏'), '混凝土护栏')
      assert.strictEqual(matcher.normalizeTerm('钢筋砼护栏'), '钢筋混凝土护栏')
      assert.strictEqual(matcher.normalizeTerm('水泥钢筋砼盖板'), '钢筋混凝土盖板')
      assert.strictEqual(matcher.normalizeTerm('水泥钢筋混凝土盖板'), '钢筋混凝土盖板')
      assert.strictEqual(matcher.normalizeTerm('其它物品'), '其他物品')
    })

    it('忽略标点、空格、大小写和直径符号，便于名称比对', function () {
      assert.strictEqual(
        matcher.normalizeText('高50cm 带反光套'),
        matcher.normalizeText('高50cm带反光套')
      )
      assert.strictEqual(
        matcher.normalizeText('Φ80×800mm'),
        matcher.normalizeText('φ80*800mm')
      )
      assert.strictEqual(
        matcher.normalizeText('SPD智能防雷监测终端（BC级三相）'),
        matcher.normalizeText('spd智能防雷监测终端(BC级三相)')
      )
    })
  })

  describe('全量映射：三份标准 282 项必须一一对应', function () {
    it('每条标准项目都精确映射到同来源、同价格、同单位的唯一计算器项目', function () {
      var mappedIds = {}
      var total = 0

      prices.standards.forEach(function (std) {
        std.categories.forEach(function (cat) {
          cat.items.forEach(function (item) {
            total++
            var calcId = findFromStd(std.id, item.name, item.spec, item.price, item.unit)
            var target = byId[calcId]
            assert.ok(calcId && target,
              std.id + ' 未匹配: ' + item.name + ' | ' + (item.spec || '') + ' | ' + item.price + ' | ' + item.unit)
            assert.strictEqual(target.source, std.id,
              item.name + ' 来源错误: ' + target.source)
            assert.strictEqual(target.price, item.price,
              item.name + ' 价格错误: ' + target.price + ' != ' + item.price)
            assert.strictEqual(target.unit || '', item.unit || '',
              item.name + ' 单位错误: ' + target.unit + ' != ' + item.unit)
            assert.ok(!mappedIds[calcId],
              '多个标准项目映射到同一计算器项目: ' + calcId)
            mappedIds[calcId] = true
          })
        })
      })

      assert.strictEqual(total, 282)
      assert.strictEqual(Object.keys(mappedIds).length, 282)
      prices.categories.forEach(function (cat) {
        cat.items.forEach(function (item) {
          assert.ok(mappedIds[item.id], '计算器项目未被标准页映射: ' + item.id)
        })
      })
    })
  })

  describe('回归用例：此前错误映射的同名多规格项目', function () {
    it('ETC 门架钢结构 2+1 至 6+1 各自映射正确', function () {
      var cases = [
        ['ETC门架钢结构(2+1)', 160000, 'etc-gantry-2'],
        ['ETC门架钢结构(3+1)', 190000, 'etc-gantry-3'],
        ['ETC门架钢结构(4+1)', 220000, 'etc-gantry-4'],
        ['ETC门架钢结构(5+1)', 273549, 'etc-gantry-5'],
        ['ETC门架钢结构(6+1)', 296345, 'etc-gantry-6']
      ]
      cases.forEach(function (c) {
        assert.strictEqual(findFromStd('2020', c[0], '', c[1], '套'), c[2])
      })
    })

    it('通信光缆不同芯数映射正确', function () {
      assert.strictEqual(findFromStd('2020', '通信光缆48芯', '', 25, '米'), 'fiber-48')
      assert.strictEqual(findFromStd('2020', '通信光缆38芯', '', 19, '米'), 'fiber-38')
      assert.strictEqual(findFromStd('2020', '通信光缆28芯', '', 17, '米'), 'fiber-28')
      assert.strictEqual(findFromStd('2020', '通信光缆4芯', '', 12, '米'), 'fiber-4')
    })

    it('单面波形梁钢护栏不同型号和部位映射正确', function () {
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-A-4E(立柱)', '', 480, '根'), 'gr-a-post')
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-A-4E(波形板三波板)', '', 300, '米'), 'gr-a-beam')
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-SB-2E(立柱)', '', 640, '根'), 'gr-sb-post')
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-SB-2E(波形板三波板)', '', 440, '米'), 'gr-sb-beam')
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-SA-3E(立柱)', '', 950, '根'), 'gr-sa-post')
      assert.strictEqual(findFromStd('2020', '单面波形梁钢护栏Gr-SA-3E(波形板三波板)', '', 380, '米'), 'gr-sa-beam')
    })

    it('可导向防撞垫 TS/TA/TB 级映射正确', function () {
      assert.strictEqual(findFromStd('2020', '可导向防撞垫 TS级', '', 30000, '处'), 'crash-cushion-ts')
      assert.strictEqual(findFromStd('2020', '可导向防撞垫 TA级', '', 20000, '处'), 'crash-cushion-ta')
      assert.strictEqual(findFromStd('2020', '可导向防撞垫 TB级', '', 17000, '处'), 'crash-cushion-tb')
    })

    it('锥形交通路标不同高度映射正确', function () {
      assert.strictEqual(findFromStd('2020', '锥形交通路标', '高75cm 带反光套', 90, '个'), 'cone-75-ref-2020')
      assert.strictEqual(findFromStd('2020', '锥形交通路标', '高50cm 带反光套', 80, '个'), 'cone-50-ref-2020')
      assert.strictEqual(findFromStd('2020', '锥形交通路标', '高90cm 带反光套', 100, '个'), 'cone-90-ref')
    })

    it('桥梁护栏 2020 项目不会误映射到 1998 项目', function () {
      assert.strictEqual(findFromStd('2020', '普通金属制梁柱式护栏', '', 891, '米'), 'brg-metal-beam-2020')
      assert.strictEqual(findFromStd('2020', '钢筋混凝土墙式护栏(桥)', '', 1604, '米'), 'brg-rc-wall-2020')
      assert.strictEqual(findFromStd('2020', '砖石护栏(桥)', '', 459, '米'), 'brg-brick-stone-2020')
    })

    it('1998 污染公路不同表述映射正确', function () {
      assert.strictEqual(findFromStd('1998', '污染公路（沙、石、泥土、垃圾）', '', 5, '平方米'), 'pollute-mud-1998')
      assert.strictEqual(findFromStd('1998', '污染公路（油类品、化学物品-水泥路面）', '', 60, '平方米'), 'pollute-oil-cc-1998')
      assert.strictEqual(findFromStd('1998', '污染公路（油类品、化学物品-沥青路面）', '', 120, '平方米'), 'pollute-oil-ac-1998')
      assert.strictEqual(findFromStd('1998', '污染公路（其它物品）', '', 5, '平方米'), 'pollute-other-1998')
    })

    it('2020 钢管反光示警桩按规格映射正确', function () {
      assert.strictEqual(findFromStd('2020', '钢管反光示警桩', '89mm', 350, '根'), 'warn-post-89-2020')
      assert.strictEqual(findFromStd('2020', '钢管反光示警桩', '114mm', 600, '根'), 'warn-post-114-2020')
    })

    it('2020 称重相关项目规格映射正确', function () {
      assert.strictEqual(findFromStd('2020', '一体化摄像机', '', 31000, '套'), 'integrated-camera')
      assert.strictEqual(findFromStd('2020', '称重控制器', '带称重板', 50000, '套'), 'weight-ctrl-v2')
    })

    it('1999 全部 8 项映射正确', function () {
      var cases = [
        ['钻石级反光标志牌', '', 2600, '平方米', 'diamond-ref-sign'],
        ['锥形交通路标', '高100cm 反光膜 A款', 250, '个', 'cone-100-ref-a'],
        ['锥形交通路标', '高100cm 反光膜 B款', 200, '个', 'cone-100-ref-b'],
        ['改性沥青砼路面', '', 380, '平方米', 'mod-ac-pavement-99'],
        ['钢桥面行车道改性沥青砼铺装', '', 2180, '平方米', 'steel-deck-ac'],
        ['油类品、化学物品污染改性沥青砼路面', '', 350, '平方米', 'pollute-mod-ac-99'],
        ['水泥混凝土路面', '高速公路专用', 440, '平方米', 'cc-pavement-highway'],
        ['油类品、化学物品污染水泥砼路面', '高速公路专用', 80, '平方米', 'pollute-cc-highway']
      ]
      cases.forEach(function (c) {
        assert.strictEqual(findFromStd('1999', c[0], c[1], c[2], c[3]), c[4])
      })
    })
  })

  describe('边界情况', function () {
    it('精确 key 匹配无需 meta 也能工作', function () {
      assert.strictEqual(matcher.findCalcId('通信光缆', '38芯', idMap, masterList, '2020'), 'fiber-38')
      assert.strictEqual(matcher.findCalcId('钻石级反光标志牌', '', idMap, masterList, '1999'), 'diamond-ref-sign')
    })

    it('无法区分同名多规格且无 meta 时不返回错误项目', function () {
      assert.strictEqual(matcher.findCalcId('通信光缆', '', idMap, masterList, '2020'), '')
    })

    it('未知规格不会强行回退到同名首项', function () {
      assert.strictEqual(
        matcher.findCalcId('钢管反光示警桩', '999mm', idMap, masterList, '2020', { price: 999, unit: '根' }),
        ''
      )
    })

    it('不得仅凭唯一价格和单位映射无关名称', function () {
      assert.strictEqual(
        matcher.findCalcId('完全不存在的名称', '', idMap, masterList, '1998', { price: 2120, unit: '块' }),
        ''
      )
    })

    it('文本匹配优先于错误元数据，不误映射到同价单位项目', function () {
      assert.strictEqual(
        matcher.findCalcId('三角形反光标志牌', '边长130cm 高强级', idMap, masterList, '1998', { price: 1150, unit: '块' }),
        'tri-130-high'
      )
    })

    it('空名称和空规格返回空字符串', function () {
      assert.strictEqual(matcher.findCalcId('', '', idMap, masterList), '')
    })
  })
})
