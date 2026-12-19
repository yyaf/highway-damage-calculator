var prices = require('../data/prices.js')

// 模块级缓存：原始数据静态，全局只构建一次
var _cachedLookup = null

// 名称经过标准改写、无法只靠文本匹配的项目
var SOURCE_ALIASES = {
  '1998|污染公路（油类品、化学物品-水泥路面）|': 'pollute-oil-cc-1998',
  '1998|污染公路（油类品、化学物品-沥青路面）|': 'pollute-oil-ac-1998',
  '1998|污染公路（其它物品）|': 'pollute-other-1998',
  '1998|砼预制件铺砌边沟、截水沟|': 'precast-ditch-1998',
  '1998|普通钢筋砼梁柱式护栏|': 'brg-rc-beam',
  '1998|普通金属制梁柱式护栏|': 'brg-metal-beam-1998',
  '1998|普通钢筋砼柱、金属混合式护栏|': 'brg-mixed',
  '1998|不锈钢护栏、豪华型护栏、其它型式护栏|按实计算': 'brg-other',
  '2020|普通金属制梁柱式护栏|': 'brg-metal-beam-2020'
}

// 统一建材术语和常见异体写法
function normalizeTerm(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/水泥钢筋砼/g, '钢筋混凝土')
    .replace(/水泥钢筋混凝土/g, '钢筋混凝土')
    .replace(/钢筋砼/g, '钢筋混凝土')
    .replace(/砼/g, '混凝土')
    .replace(/其它/g, '其他')
}

// 用于模糊比较的紧凑文本：忽略标点、空格、直径符号和大小写
function normalizeText(text) {
  return normalizeTerm(text)
    .replace(/[（）()\[\]{}<>《》,，、。.;；:：\-—_/\\|*×+~!！?？'"“”‘’\s]/g, '')
    .replace(/[ΦφØø]/g, '')
}

function withoutFillers(text) {
  return text.replace(/[带含]/g, '')
}

// 构建标准页原始项目与计算器项目的查找结构
function buildLookupStructures() {
  if (_cachedLookup) return _cachedLookup

  var idMap = {}
  var masterList = []

  prices.categories.forEach(function (cat) {
    cat.items.forEach(function (item) {
      masterList.push({
        id: item.id,
        name: item.name,
        spec: item.spec || '',
        source: item.source || '',
        price: item.price,
        unit: item.unit || ''
      })
      idMap[item.name + '|' + (item.spec || '') + '|' + (item.source || '')] = item.id
    })
  })

  _cachedLookup = { idMap: idMap, masterList: masterList }
  return _cachedLookup
}

function selectCandidates(masterList, source) {
  return source
    ? masterList.filter(function (item) { return item.source === source })
    : masterList.slice()
}

function narrowByMeta(list, meta) {
  if (!meta || typeof meta.price !== 'number' || meta.unit === undefined) return list
  return list.filter(function (item) {
    return item.price === meta.price && item.unit === meta.unit
  })
}

function pickUniqueCandidate(matches, meta) {
  if (matches.length === 1) return matches[0].id
  if (matches.length > 1) {
    var narrowed = narrowByMeta(matches, meta)
    if (narrowed.length === 1) return narrowed[0].id
  }
  return ''
}

// 查找标准项目对应的计算器 ID。
// meta 可传入 { price, unit }，用于在同名多规格项目之间精确定位。
function findCalcId(itemName, itemSpec, idMap, masterList, source, meta) {
  itemName = itemName || ''
  itemSpec = itemSpec || ''
  if (!itemName && !itemSpec) return ''

  var key
  if (source) {
    key = itemName + '|' + itemSpec + '|' + source
    if (idMap[key]) return idMap[key]
  }

  if (!source) {
    var sources = ['1998', '1999', '2020']
    for (var i = 0; i < sources.length; i++) {
      key = itemName + '|' + itemSpec + '|' + sources[i]
      if (idMap[key]) return idMap[key]
    }
  }

  if (source) {
    key = source + '|' + itemName + '|' + itemSpec
    if (SOURCE_ALIASES[key]) return SOURCE_ALIASES[key]
  }

  var candidates = selectCandidates(masterList, source)
  if (candidates.length === 0) return ''

  var rawFull = normalizeText(itemName + itemSpec)
  var rawFullLoose = withoutFillers(rawFull)
  var exactFull = candidates.filter(function (item) {
    var full = normalizeText(item.name + item.spec)
    return full === rawFull || withoutFillers(full) === rawFullLoose
  })
  if (exactFull.length > 0) return pickUniqueCandidate(exactFull, meta)

  var rawName = normalizeText(itemName)
  var nameMatches = candidates.filter(function (item) {
    return normalizeText(item.name) === rawName
  })
  if (nameMatches.length > 0) return pickUniqueCandidate(nameMatches, meta)

  return ''
}

module.exports = {
  normalizeTerm: normalizeTerm,
  normalizeText: normalizeText,
  buildLookupStructures: buildLookupStructures,
  findCalcId: findCalcId
}
