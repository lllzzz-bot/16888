# 流量蜂红薯扫码发布 · 飞书字段捷径（FaaS）

在多维表格里填「标题 / 正文 / 图片或视频 / 标签」，一键生成小红书扫码发布二维码。

## 它做什么

1. 字段捷径读取当前行的四个字段；
2. 调用你的发布服务 `POST /api/rows` 建一条记录，再 `POST /api/shortcut/run` 生成发布码；
3. 把二维码 PNG 作为**附件**返回，扫码地址作为文本返回；
4. 手机扫码打开 `https://lizhi1688.bond/p/<code>`，保存图片 + 复制文案 → 小红书 App 发布。

> 小红书 V9.26+ 限制了外部自动带入标题/文案，所以扫码页采用「保存素材 + 复制文案」的手动兜底；配了小红书开放平台 appKey 后会自动切换为「一键分享到小红书」。

## 目录

```
.
├── src/index.ts        # 字段捷径实现（basekit.addField）
├── test/index.ts       # 本地调试入口
├── app.json            # 飞书 App ID
├── package.json
└── tsconfig.json
```

## 开发

```bash
npm install
npm run dev      # 本地调试
npm run build    # 编译
npm run pack     # 打包，产物在 output/output_*.zip
```

## 入参

| key | 类型 | 说明 |
| --- | --- | --- |
| serviceUrl | 文本（必填） | 发布服务公网地址，例如 `https://lizhi1688.bond` |
| title | 文本（必填） | 笔记标题 |
| body | 文本 | 笔记正文，可含 `#话题` |
| media | 附件（必填） | 图片 1–18 张，或 1 个视频 |
| tags | 文本 | 标签，空格/逗号分隔 |

## 出参

| key | 类型 | 说明 |
| --- | --- | --- |
| qrImage | 附件 | 发布二维码 PNG |
| link | 文本（主键） | 扫码发布地址 |
| code | 文本 | 发布码 |

## 发布到飞书

字段捷径 FaaS 版目前通过官方表单提审，不是开放平台「应用能力」上传：

1. 把本仓库设为公开；
2. 打开 <https://feishu.feishu.cn/share/base/form/shrcnwTXnFVAbMPOSeaOFwIAnbf>；
3. 插件名称「流量蜂扫码发布」、服务地址填 `https://lizhi1688.bond`、App ID `cli_ab9adf401538dce1`，附上本仓库地址；
4. 审核通过后，在多维表格「添加字段 → 字段捷径」里搜索安装。

## 服务端

配套服务 `xhs-qr-publish`（Node 零依赖）：

- `GET /api/state`
- `POST /api/rows`
- `POST /api/shortcut/run`
- `GET /p/<code>` 手机发布页
- `GET /qr/<code>.png` 二维码 PNG
- `POST /api/publish` 回写发布状态

部署地址：<https://lizhi1688.bond>
