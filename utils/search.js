var SOURCE_TEXT = {
  '1998': '38号 1998',
  '1999': '263号 1999',
  '2020': '352号 2020'
}

var COMPACT_RE = /[（）()\[\]{}<>《》,，、。.;；:：\-—_/\\|*×✕+~!！?？'"“”‘’\s]/g

// 展示顺序：1998 → 1999 → 2020（仅作为展示排序，不代表法定适用优先级）
function getPriority(item) {
  if (!item) return 4
  if (typeof item.priority === 'number') return item.priority
  if (item.source === '1998') return 0
  if (item.source === '1999') return 1
  if (item.source === '2020') return 2
  return 3
}

function toHalfWidth(text) {
  var result = ''
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i)
    if (code === 0x3000) {
      result += ' '
    } else if (code >= 0xFF01 && code <= 0xFF5E) {
      result += String.fromCharCode(code - 0xFEE0)
    } else {
      result += text.charAt(i)
    }
  }
  return result
}

function normalize(text) {
  return toHalfWidth(String(text == null ? '' : text))
    .toLowerCase()
    .replace(/水泥钢筋砼/g, '钢筋混凝土')
    .replace(/钢筋砼/g, '钢筋混凝土')
    .replace(/砼/g, '混凝土')
    .replace(/[ΦφØø]/g, 'φ')
    .replace(/[×✕*]/g, 'x')
    .replace(/\s+/g, ' ')
    .trim()
}

function compact(text, stripFillers) {
  var value = normalize(text).replace(COMPACT_RE, '')
  if (stripFillers) value = value.replace(/[带含](?=.)/g, '')
  return value
}

function tokenize(keyword) {
  var normalized = normalize(keyword)
  if (!normalized) return []
  return normalized.split(/\s+/).filter(function (token) { return token.length > 0 })
}

function scoreMatch(haystack, needle) {
  if (!haystack || !needle) return -1
  var index = haystack.indexOf(needle)
  if (index !== -1) {
    var score = 1000
    if (index === 0) score += 150
    score += Math.max(0, 120 - index * 4)
    score += Math.round((needle.length / haystack.length) * 80)
    score += needle.length * 12
    return score
  }

  var first = -1
  var last = -1
  var pos = 0
  var contiguous = 0
  var previous = -2
  for (var i = 0; i < needle.length; i++) {
    var found = haystack.indexOf(needle.charAt(i), pos)
    if (found === -1) return -1
    if (first === -1) first = found
    if (found === previous + 1) contiguous++
    last = found
    previous = found
    pos = found + 1
  }

  var gaps = Math.max(0, (last - first + 1) - needle.length)
  var fuzzyScore = 550
  fuzzyScore -= first * 3
  fuzzyScore -= gaps * 18
  fuzzyScore += contiguous * 10
  fuzzyScore += needle.length * 8
  return Math.max(1, fuzzyScore)
}

// 计算关键词在字段中的匹配分数：先做原始紧凑匹配，再兼容“带/含”填充词差异
function matchToken(text, token) {
  if (!text || !token) return -1
  var rawScore = scoreMatch(compact(text, false), compact(token, false))
  if (rawScore >= 0) return rawScore
  return scoreMatch(compact(text, true), compact(token, true))
}

function buildFields(item) {
  var name = normalize(item.name)
  var spec = normalize(item.spec)
  var category = normalize(item.categoryName || item.category || '')
  var source = normalize((item.source || '') + ' ' + (SOURCE_TEXT[item.source] || ''))

  return [
    { text: name, weight: 1.15 },
    { text: (name + ' ' + spec).trim(), weight: 1.0 },
    { text: spec, weight: 0.85 },
    { text: category, weight: 0.55 },
    { text: source, weight: 0.45 }
  ]
}

function scoreItem(item, keyword) {
  if (!item) return -1
  var tokens = tokenize(keyword)
  if (tokens.length === 0) return 0

  var fields = buildFields(item)
  var total = 0

  for (var i = 0; i < tokens.length; i++) {
    var best = -1
    for (var j = 0; j < fields.length; j++) {
      var field = fields[j]
      if (!field.text) continue
      var score = matchToken(field.text, tokens[i])
      if (score >= 0) {
        var weighted = score * field.weight
        if (weighted > best) best = weighted
      }
    }
    if (best < 0) return -1
    total += best
  }

  return total
}

// 过滤并排序：搜索时相关度优先，同等相关度按标准展示顺序；分类浏览可强制标准顺序优先
function filterItems(items, keyword, usageCounts, options) {
  if (!Array.isArray(items)) return []
  var counts = usageCounts || {}
  var trimmed = normalize(keyword)
  var standardFirst = !!(options && options.standardFirst)
  var rows = []

  items.forEach(function (item, index) {
    var score = scoreItem(item, keyword)
    if (score < 0) return
    var priority = getPriority(item)
    rows.push({
      item: item,
      score: score,
      priority: priority,
      usage: Number(counts[item.id]) || 0,
      index: index
    })
  })

  if (trimmed) {
    rows.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score
      if (b.usage !== a.usage) return b.usage - a.usage
      if (a.priority !== b.priority) return a.priority - b.priority
      return a.index - b.index
    })
  } else if (standardFirst) {
    rows.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority
      if (b.usage !== a.usage) return b.usage - a.usage
      return a.index - b.index
    })
  } else {
    rows.sort(function (a, b) {
      if (b.usage !== a.usage) return b.usage - a.usage
      if (a.priority !== b.priority) return a.priority - b.priority
      return a.index - b.index
    })
  }

  return rows.map(function (row) { return row.item })
}

module.exports = {
  normalize: normalize,
  tokenize: tokenize,
  matchToken: matchToken,
  getPriority: getPriority,
  scoreItem: scoreItem,
  filterItems: filterItems
}
