var prices = require('../../data/prices.js')

function countCart(cart) {
  var count = 0
  if (!cart) return count
  for (var id in cart) {
    if (cart.hasOwnProperty(id) && cart[id] > 0) count++
  }
  return count
}

Page({
  data: {
    standards: prices.standards.map(function (s) {
      var count = 0
      s.categories.forEach(function (cat) {
        count += cat.items.length
      })
      return {
        id: s.id,
        shortLabel: s.id === '1998' ? '38号' : (s.id === '1999' ? '263号' : '352号'),
        name: s.name,
        docCode: s.docCode,
        categoryCount: s.categories.length,
        itemCount: count
      }
    })
  },

  onShow: function () {
    var cartCount = 0
    try {
      cartCount = countCart(wx.getStorageSync('current_cart'))
    } catch (e) {}
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1, cartCount: cartCount })
    }
  },

  onTapStandard: function (e) {
    var id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/standard-items/standard-items?id=' + id
    })
  }
})
