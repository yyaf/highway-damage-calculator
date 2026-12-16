var SOURCE_TEXT = {
  '1998': '38号 1998',
  '1999': '263号 1999',
  '2020': '352号 2020'
}

function normalize(text) {
  return String(text == null ? '' : text).toLowerCase().trim()
}

function tokenize(keyword) {
  var normalized = normalize(keyword)
  if (!normalized) return []
  return normalized.split(/\s+/).filter(function (token) { return token.length > 0 })
}

// 计算关键词在字段中的匹配分数：连续子串优先，不连续子序列作为模糊匹配
function matchToken(text, token) {
  if (!text || !token) return -1

  var index = text.indexOf(token)
  if (index !== -1) {
    var score = 1000
    if (index === 0) score += 150
    score += Math.max(0, 120 - index * 4)
    score += Math.round((token.length / text.length) * 80)
    score += token.length * 12
    return score
  }

  var first = -1
  var last = -1
  var pos = 0
  var contiguous = 0
  var previous = -2
  for (var i = 0; i < token.length; i++) {
    var found = text.indexOf(token.charAt(i), pos)
    if (found === -1) return -1
    if (first === -1) first = found
    if (found === previous + 1) contiguous++
    last = found
    previous = found
    pos = found + 1
  }

  var gaps = Math.max(0, (last - first + 1) - token.length)
  var fuzzyScore = 550
  fuzzyScore -= first * 3
  fuzzyScore -= gaps * 18
  fuzzyScore += contiguous * 10
  fuzzyScore += token.length * 8
  return Math.max(1, fuzzyScore)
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

// 过滤并按相关度排序；相关度相同时，使用频次高者优先
function filterItems(items, keyword, usageCounts) {
  if (!Array.isArray(items)) return []
  var counts = usageCounts || {}
  var rows = []

  items.forEach(function (item, index) {
    var score = scoreItem(item, keyword)
    if (score < 0) return
    rows.push({
      item: item,
      score: score,
      usage: Number(counts[item.id]) || 0,
      index: index
    })
  })

  rows.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score
    if (b.usage !== a.usage) return b.usage - a.usage
    return a.index - b.index
  })

  return rows.map(function (row) { return row.item })
}

module.exports = {
  normalize: normalize,
  tokenize: tokenize,
  matchToken: matchToken,
  scoreItem: scoreItem,
  filterItems: filterItems
}
