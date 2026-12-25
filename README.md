# Pinebrief

Pinebrief 帮助创业者查找投资机构、核对投资条件并生成融资准备报告。它还提供美国联邦资助监测，支持按条件订阅公告，通过日历和 RSS 跟踪更新。

[访问 Pinebrief](https://pinebrief.boardx.us/?lang=zh) · [机构名录](https://pinebrief.boardx.us/network/?lang=zh) · [报告样本](https://pinebrief.boardx.us/reports/sample?lang=zh) · [资助监测](https://pinebrief.boardx.us/radar/)

## 本地运行

使用 Node.js 22.23 和 npm。在项目根目录安装主应用和 ActivityPub 服务的依赖，然后启动开发服务器。

```sh
npm ci
npm ci --prefix social --ignore-scripts
npm run dev
```

打开 [localhost](http://127.0.0.1:8792/)。本地开发配置会移除远程 AI 和 Vectorize 绑定。投资人检索使用仓库中的数据，资助监测可能访问 Grants.gov。免费功能无需 Stripe 凭据。

## 验证

```sh
npm run check
npm run check --prefix social
npm test
```

测试覆盖名录数据、匹配逻辑、报告交付、计费、资助监测和社交服务。支付测试使用模拟数据。

## 代码和数据

- [public/](public/) 包含中英双语页面和浏览器端匹配逻辑。
- [src/](src/) 包含 Cloudflare Worker、工作区、公告索引和报告服务。
- [social/](social/) 是独立的 ActivityPub Worker。
- [research/investors/](research/investors/) 记录投资机构的公开资料和核对标准。[research/registry/](research/registry/) 提供名录的分地区数据、来源和使用说明。更新源数据后运行 `npm run registry` 重新生成名录。
- [scripts/](scripts/) 包含数据处理、页面测试和运维脚本。部分脚本默认访问线上服务，使用前请核对目标地址。

名录收录登记信息和公开研究线索。联系机构前，请通过原始来源核实当前投资范围和申请条件。第三方数据的出处与使用条件见[数据来源说明](public/network-sources/index.html)。

## 部署配置

部署前请检查 [wrangler.jsonc](wrangler.jsonc) 和 [social/wrangler.jsonc](social/wrangler.jsonc)，为自己的 Cloudflare 账号配置 Worker 名称、域名、队列、向量索引和其他绑定。社交服务的 KV 命名空间 ID 和 Stripe 客户门户配置均为占位值，启用相应服务前请替换。修改绑定后用 `npm run types` 更新类型。

请将本地密钥保存在未纳入版本控制的 `.dev.vars` 中，部署环境使用 Worker Secrets。请勿提交工作区私钥、私有订阅链接、支付密钥或运维日志。

This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services.
