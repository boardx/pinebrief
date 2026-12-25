# VC List 投资机构研究线索

**来源与许可**　本表基于 [VC List](https://vclist.org/) 发布的 [Free Venture Capital Database](https://vclist.org/data/) 制作。原始 [investors.csv](https://vclist.org/data/investors.csv) 按 [Creative Commons Attribution 4.0 International（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/) 提供。Pinebrief 进行了筛选、分类映射、标签拆分和去重，未取得或暗示 VC List 对本产品的认可。

网站、下载文件及后续再分发应保留来源、原数据链接、许可链接和修改说明。可在同一页面或导出说明中写明“数据来自 [VC List](https://vclist.org/data/)，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，Pinebrief 已筛选、重分类并去重”。不对本来源的获许可用途添加法律或技术限制。该许可不代表可以使用各机构的商标、处理私人联系方式或代创业者联系投资人。

## 结果与边界

本地输入共 1,414 行，下载于 2026-12-25 UTC。SHA-256 为 `bfdb8f9d1a053a50506c7e311c48aed91e65aa6fd100e80d35ba702dedbedaa3`。本批保留 1,103 条二级研究线索，包括 916 家创投机构、92 家企业投资机构、47 个有投资说明的加速或孵化项目、40 个天使投资网络及 8 家有投资说明的创业工作室。按来源总部字段涉及 61 个国家和地区。跨数据来源合并后数量会继续减少。

`asOf` 使用 VC List 原始 `checked` 日期。保留记录中，1,074 条为 2026-11-22，21 条为 2026-12-12，8 条为 2026-12-13。日期仅代表原始来源的核对时间。未批量访问第三方网站，未逐家核实域名归属、实时可用性、当前活跃状态、直投能力、投资条款、剩余预算或申请入口。记录不得标为监管认证或已由 Pinebrief 对照官网核验。投资人自行披露的条件、适用地区和实际接洽渠道需要另行核实。

## 处理规则

- 每条保留原始 `slug`、VC List 详情页、来源声明的网站与总部国家代码。地区、行业和轮次字段按分号切分，保留原始标签和次序。总部所在地与目标市场分列。金额、私人联系、合伙人、社交账号、推介文案和提交入口均不导入。
- 常规 VC 和微型创投归入 `vc`，企业投资归入 `corporate`，天使投资网络归入 `network`。带明确投资说明的孵化器和加速项目归入 `accelerator`，创业工作室归入 `private`。本批未保留仅有机构或出版物链接的个人天使。名称为 Placeholder 的机构有[同名真实创投官网](https://www.placeholder.vc/)，保留该条。
- 55 条没有合适的 HTTPS 网站，140 条项目缺少充分投资证据或与母机构重复，68 条企业投资记录仅指向综合集团首页，11 条个人记录缺少单独确认的个人投资网站，2 条身份或国家字段未通过检查，另有 35 条因协会、历史名称、重复实体、身份与域名不一致或类别存疑等原因暂不纳入。剔除仅表示未达到本次证据门槛。
- 网站须为 HTTPS，使用公共形态的域名，排除明显的社交平台、缩短链接、用户凭据、异常端口、查询字符串及异常路径。分别对去除 www 前缀的完整主机名、标准化名称及来源编号去重。独立运营的子域名仍可能属于同一集团，如 500 Istanbul 和 500 Global。计数是机构与项目线索数，不代表独立最终控制人数量。

## 复跑

使用 Python 3.9 或更新版本在仓库根目录运行 `python3 scripts/registry-vclist.py`。脚本仅读取本地 `.local/registry/vclist/investors.csv`，输出 `research/registry/vclist.json`，不联网。更新原始 CSV 时需要重新核对来源许可、日期、新地区和项目清单，并调整审查名单与本说明中的统计。
