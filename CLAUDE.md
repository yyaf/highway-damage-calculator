# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

高速公路路产损害赔偿金额计算器 — 微信小程序。基于粤交路〔1998〕38号、粤交路〔1999〕263号和粤公路函〔2020〕352号三份官方标准，纯前端实现。

## 项目结构

```
├── app.js / app.json / app.wxss   # 小程序入口，tabBar 三页配置
├── data/prices.js                 # 赔偿标准数据（282项，三份标准，15大分类）
├── utils/
│   ├── calculator.js              # 购物车计算 + 文本报告生成
│   ├── calc-id-matcher.js         # 标准项目与计算器项目精准关联
│   ├── search.js                  # 关键词模糊搜索、文本规范化与相关度排序
│   ├── usage-tracker.js           # 使用频次追踪（wx.Storage）
│   └── history.js                 # 版本化历史记录读写与快照（wx.Storage）
├── tests/                         # 单元测试（324用例，node:test）
│   ├── wx-mock.js                 # 微信 API Mock
│   ├── calculator.test.js         # 工具函数测试
│   ├── calc-id-matcher.test.js    # 标准项目映射测试
│   ├── search.test.js             # 模糊搜索测试
│   ├── calculator-page.test.js    # 计算页状态管理测试
│   ├── standard-items-page.test.js # 标准详情页测试
│   ├── profile-page.test.js       # 历史记录与我的页面测试
│   ├── history.test.js            # 历史版本与异常存储测试
│   ├── prices.test.js             # 数据完整性测试
│   ├── usage-tracker.test.js      # 使用频次测试
│   ├── app-shell.test.js          # 启动与导航测试
│   └── regression-hardening.test.js # 边界与兼容回归测试
├── custom-tab-bar/                # 自定义 TabBar 组件
├── pages/
│   ├── calculator/                # Tab1 计算：搜索展开 + 物品选择 + 清单 + 中文大写金额
│   ├── standards/                 # Tab2 标准：三份标准文件卡片列表
│   ├── standard-items/            # 标准详情：只读浏览某标准的分类和项目
│   └── profile/                   # Tab3 我的：历史记录 + 版本 + 作者 + 免责声明
```

## 开发命令

在微信开发者工具中直接打开项目根目录即可运行，无需构建/安装依赖。

## 核心数据流

1. `data/prices.js` 导出 `categories`（按业务分类汇总、保留三份标准独立条目的计算器数据）和 `standards`（按来源分组的原始数据，供标准页浏览）
2. 购物车状态 `{ [itemId]: quantity }` 通过 `wx.Storage('current_cart')` 持久化
3. 使用频次 `wx.Storage('usage_count')` 在 `addItem` 时累加，搜索按相关度、使用频次和标准展示顺序排列
4. 历史记录 `wx.Storage('calc_history')` 在 `copyReport` 时保存，包含 `schemaVersion: 2`、`customPrices` 和项目明细 `items` 快照
5. 已选清单和中文大写金额直接在计算页展示，无独立明细页

## 关键约定

- "按实计算"项目 `price: 0`，未填写自定义单价时不参与金额计算，填写后按自定义单价计算
- 同名项目在不同标准中出现时分别标记为独立条目（`source: '1998'` / `source: '2020'`），不合并
- 默认常用列表按使用频次排列；关键词搜索按“相关度 → 使用频次 → 38号 → 263号 → 352号”展示顺序排列；分类浏览按文件展示顺序排列。该顺序只表示界面展示，不代表法定适用优先级
- 263号（1999年）为增补标准，单独标记 `source: '1999'`
- 历史记录最多保留 50 条；点击历史先展示明细，再选择复制或恢复。旧记录缺少项目快照、旧项目 ID 或自定义单价时，应明确提示并阻止误恢复
- 金额统一按分四舍五入，`roundMoney()` 负责消除浮点尾差
- 数量上限为 `999999`，自定义单价上限为 `9999999.99`；非法、空值、非整数或超限输入不得静默删除项目或覆盖原值
- 搜索统一规范化全半角标点、直径符号、`带/含`、`砼/混凝土` 等常见差异
- Storage 读取需校验结构；读写失败应向页面反馈，不得静默吞掉或误报成功
- 按实计算项目未填写单价时在合计栏提示，复制前弹出确认
- 删除/清空清单和标准页移除项目均提供撤销入口
