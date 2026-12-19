var prices = require('../data/prices.js')

var MAX_QUANTITY = 999999
var MAX_CUSTOM_PRICE = 9999999.99
var MAX_CHINESE_AMOUNT = 999999999999999

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// 构建 priceMap 方便快速查找: { itemId: { name, spec, unit, price } }
function buildPriceMap() {
  var map = {}
  prices.categories.forEach(function (cat) {
    cat.items.forEach(function (item) {
      map[item.id] = item
    })
  })
  return map
}

function addItem(cart, itemId) {
  cart = isPlainObject(cart) ? cart : {}
  var current = parseQuantity(cart[itemId], { clamp: true }) || 0
  cart[itemId] = Math.min(MAX_QUANTITY, current + 1)
  return cart
}

function removeItem(cart, itemId) {
  cart = isPlainObject(cart) ? cart : {}
  if (cart[itemId] && cart[itemId] > 0) {
    cart[itemId] = cart[itemId] - 1
    if (cart[itemId] === 0) {
      delete cart[itemId]
    }
  }
  return cart
}

function setQuantity(cart, itemId, n) {
  cart = isPlainObject(cart) ? cart : {}
  var qty = parseQuantity(n)
  if (qty === null) return cart
  if (qty === 0) {
    delete cart[itemId]
  } else {
    cart[itemId] = qty
  }
  return cart
}

// 金额统一按分四舍五入，避免 0.1 * 3 等浮点尾差
function roundMoney(num) {
  var n = parseFloat(num)
  if (!isFinite(n)) return 0
  var offset = n >= 0 ? 1e-9 : -1e-9
  var rounded = Math.round((n + offset) * 100) / 100
  return isFinite(rounded) ? rounded : 0
}

function parseQuantity(value, options) {
  var clamp = !!(options && options.clamp)
  var qty
  if (typeof value === 'number') {
    if (!isFinite(value) || value < 0 || !Number.isInteger(value)) return null
    qty = value
  } else {
    var str = String(value == null ? '' : value).trim()
    if (!/^\d+$/.test(str)) return null
    qty = Number(str)
    if (!isFinite(qty) || !Number.isSafeInteger(qty)) return null
  }
  if (qty > MAX_QUANTITY) return clamp ? MAX_QUANTITY : null
  return qty
}

function parsePrice(value) {
  var price
  if (typeof value === 'number') {
    if (!isFinite(value) || value < 0) return null
    price = value
  } else {
    var str = String(value == null ? '' : value).trim()
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(str)) return null
    price = Number(str)
    if (!isFinite(price)) return null
  }
  if (!isFinite(price) || price < 0 || price > MAX_CUSTOM_PRICE) return null
  var rounded = roundMoney(price)
  if (!isFinite(rounded) || rounded < 0 || rounded > MAX_CUSTOM_PRICE) return null
  return rounded
}

function sanitizeCustomPrices(customPrices, priceMap) {
  var clean = {}
  if (!isPlainObject(customPrices) || !isPlainObject(priceMap)) {
    return clean
  }
  for (var id in customPrices) {
    if (!customPrices.hasOwnProperty(id) || !priceMap[id]) continue
    var price = parsePrice(customPrices[id])
    if (price !== null && price > 0) clean[id] = price
  }
  return clean
}

// 清理已失效或非法的购物车条目
function sanitizeCart(cart, priceMap) {
  var clean = {}
  if (!isPlainObject(cart) || !isPlainObject(priceMap)) return clean
  for (var id in cart) {
    if (!cart.hasOwnProperty(id)) continue
    var qty = parseQuantity(cart[id], { clamp: true })
    if (priceMap[id] && qty > 0) {
      clean[id] = qty
    }
  }
  return clean
}

function getEffectivePrice(item, customPrices) {
  var custom = customPrices && customPrices[item.id]
  var parsed = parsePrice(custom)
  if (parsed !== null && parsed > 0) return parsed
  return roundMoney(item.price || 0)
}

function getSubtotal(itemId, quantity, priceMap, customPrices) {
  var item = isPlainObject(priceMap) && priceMap[itemId]
  if (!item) return 0
  var qty = parseQuantity(quantity, { clamp: true })
  if (qty === null || qty <= 0) return 0
  return roundMoney(getEffectivePrice(item, customPrices) * qty)
}

function getTotal(cart, priceMap, customPrices) {
  var total = 0
  if (!isPlainObject(cart) || !isPlainObject(priceMap)) return 0
  for (var id in cart) {
    if (cart.hasOwnProperty(id)) {
      var qty = parseQuantity(cart[id], { clamp: true })
      if (qty > 0) total += getSubtotal(id, qty, priceMap, customPrices)
    }
  }
  return roundMoney(total)
}

function getDetail(cart, priceMap, customPrices) {
  var list = []
  if (!isPlainObject(cart) || !isPlainObject(priceMap)) return list
  for (var id in cart) {
    if (cart.hasOwnProperty(id)) {
      var qty = parseQuantity(cart[id], { clamp: true })
      if (!(qty > 0)) continue
      var item = priceMap[id]
      if (item) {
        var effPrice = getEffectivePrice(item, customPrices)
        list.push({
          id: id,
          name: item.name,
          spec: item.spec,
          unit: item.unit,
          price: item.price,
          source: item.source,
          effectivePrice: effPrice,
          quantity: qty,
          subtotal: roundMoney(effPrice * qty)
        })
      }
    }
  }
  return list
}

function getSelectedCount(cart, priceMap) {
  var count = 0
  if (!isPlainObject(cart)) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && (!priceMap || priceMap[id])) {
      var qty = parseQuantity(cart[id], { clamp: true })
      if (qty > 0) count++
    }
  }
  return count
}

// 返回尚未填写自定义单价的“按实计算”项目
function getIncompleteItems(cart, priceMap, customPrices) {
  var list = []
  if (!isPlainObject(cart) || !isPlainObject(priceMap)) return list
  for (var id in cart) {
    if (!cart.hasOwnProperty(id)) continue
    var qty = parseQuantity(cart[id], { clamp: true })
    if (!(qty > 0)) continue
    var item = priceMap[id]
    if (!item) continue
    if (getEffectivePrice(item, customPrices) <= 0) {
      list.push({
        id: id,
        name: item.name,
        unit: item.unit,
        quantity: qty
      })
    }
  }
  return list
}

function sourceLabel(source) {
  if (source === '1998') return '38号'
  if (source === '1999') return '263号'
  if (source === '2020') return '352号'
  return ''
}

function formatReport(cart, priceMap, customPrices) {
  var detail = getDetail(cart, priceMap, customPrices)
  if (detail.length === 0) return ''

  var items = detail.map(function (d) {
    var specStr = d.spec ? '(' + d.spec + ')' : ''
    var srcStr = '[' + sourceLabel(d.source) + '] '
    var custom = customPrices && customPrices[d.id]
    var customStr = custom !== undefined && custom !== null && d.effectivePrice !== roundMoney(d.price)
      ? '(单价¥' + formatMoney(d.effectivePrice) + ')'
      : ''
    return d.name + specStr + srcStr + d.quantity + d.unit + customStr
  }).join('、')

  var total = 0
  detail.forEach(function (d) { total += d.subtotal })
  total = roundMoney(total)

  return '路产损坏清单：' + items + '。路损金额合计：¥' + formatMoney(total) + '元。'
}

function formatMoney(num) {
  var n = roundMoney(num)
  if (!isFinite(n)) return '0'
  // 去掉末尾多余的零：1234.50 → 1234.5, 1234.00 → 1234
  var fixed = Math.abs(n) < 1e21 ? n.toFixed(2) : expandExponential(n)
  if (fixed.indexOf('.') !== -1) {
    fixed = fixed.replace(/0+$/, '').replace(/\.$/, '')
  }
  return fixed
}

function expandExponential(num) {
  var text = String(num).toLowerCase()
  if (text.indexOf('e') === -1) return text
  var parts = text.split('e')
  var sign = ''
  if (parts[0].charAt(0) === '-') {
    sign = '-'
    parts[0] = parts[0].slice(1)
  }
  var exponent = parseInt(parts[1], 10)
  var digits = parts[0].replace('.', '')
  var dotIndex = parts[0].indexOf('.')
  var intLength = dotIndex === -1 ? parts[0].length : dotIndex
  var position = intLength + exponent
  if (position <= 0) return sign + '0.' + new Array(-position + 1).join('0') + digits
  if (position >= digits.length) return sign + digits + new Array(position - digits.length + 1).join('0')
  return sign + digits.slice(0, position) + '.' + digits.slice(position)
}

// 数字转中文大写金额
function numberToChinese(num) {
  var digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
  var radices = ['', '拾', '佰', '仟']
  var bigRadices = ['', '万', '亿', '万亿', '亿亿']

  var n = parseFloat(num)
  if (!isFinite(n) || Math.abs(n) > MAX_CHINESE_AMOUNT) return ''

  n = roundMoney(n)
  if (!isFinite(n)) return ''
  if (n === 0) return '零元整'

  var negative = n < 0
  if (negative) n = -n

  // 分离整数和分，避免浮点误差导致角/分越界
  var intPart = Math.floor(n)
  var cents = Math.round((n - intPart) * 100)
  if (cents === 100) {
    intPart += 1
    cents = 0
  }

  var result = ''

  // 处理整数部分
  if (intPart === 0) {
    result = '零'
  } else {
    var zeroCount = 0
    var strInt = intPart.toString()
    if (!/^\d+$/.test(strInt)) return ''
    var len = strInt.length

    for (var i = 0; i < len; i++) {
      var p = len - i - 1           // 从高位到低位的索引
      var d = parseInt(strInt[i])    // 当前数字
      var quotient = Math.floor(p / 4)  // 万/亿 层级
      var modulus = p % 4             // 个十百千

      if (quotient >= bigRadices.length) return ''

      if (d === 0) {
        zeroCount++
      } else {
        if (zeroCount > 0) {
          result += '零'
          zeroCount = 0
        }
        result += digits[d] + radices[modulus]
      }

      // 每4位加万/亿单位
      if (modulus === 0 && zeroCount < 4) {
        result += bigRadices[quotient]
        zeroCount = 0
      }
    }
  }

  result += '元'

  // 处理小数部分
  if (cents === 0) {
    result += '整'
  } else {
    var jiao = Math.floor(cents / 10)
    var fen = cents % 10
    if (jiao > 0) result += digits[jiao] + '角'
    else if (intPart > 0 && fen > 0) result += '零'
    if (fen > 0) result += digits[fen] + '分'
    if (jiao > 0 && fen === 0) result += '整'
  }

  return (negative ? '负' : '') + result
}

module.exports = {
  MAX_QUANTITY: MAX_QUANTITY,
  MAX_CUSTOM_PRICE: MAX_CUSTOM_PRICE,
  buildPriceMap: buildPriceMap,
  addItem: addItem,
  removeItem: removeItem,
  setQuantity: setQuantity,
  roundMoney: roundMoney,
  parseQuantity: parseQuantity,
  parsePrice: parsePrice,
  sanitizeCustomPrices: sanitizeCustomPrices,
  sanitizeCart: sanitizeCart,
  getSubtotal: getSubtotal,
  getTotal: getTotal,
  getDetail: getDetail,
  getSelectedCount: getSelectedCount,
  getIncompleteItems: getIncompleteItems,
  sourceLabel: sourceLabel,
  formatReport: formatReport,
  formatMoney: formatMoney,
  numberToChinese: numberToChinese
}
