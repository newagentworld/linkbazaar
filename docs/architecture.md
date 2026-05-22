# 架构文档

## 系统概述

LinkBazaar 是一个 C2C 推广链接市场平台。用户可自由发布各类推广链接，并设置额外返利规则，使自己的链接在市场中具备竞争力。

## 核心概念

### 发布者 (Publisher)
- 发布自己的推广链接
- 设置额外返利（从自己收益中让利给使用者）
- 管理链接状态

### 使用者 (Consumer)
- 浏览和搜索推广链接
- 比较不同发布者的让利力度
- 使用链接后获得返利

### 链接 (Link)
- 外部产品的推广链接
- 发布者设定的额外返利
- 分类/标签/验证状态

## 数据模型

```
User {
  id, username, email, wallet_balance, reputation_score
}

Link {
  id, publisher_id, title, description, url, category,
  base_reward, extra_reward, status, clicks, conversions
}

Transaction {
  id, link_id, consumer_id, amount, status, timestamp
}
```

## 技术栈

待定。
