# SEC 私募基金管理机构登记研究

本次使用美国证券交易委员会 [2026 年 12 月投资顾问月报名册](https://www.sec.gov/data-research/sec-markets-data/information-about-registered-investment-advisers-exempt-reporting-advisers)。两份 CSV 的 ZIP 成员日期均为 2026-12-01，也是本批记录的 `asOf`。采集日期为 2026-12-25 UTC。该日期表示名册快照，各家最近一次提交 Form ADV 的日期可能更早。后续变化以 [IAPD](https://adviserinfo.sec.gov/) 的机构详情页为准。

| 原始名册 | 在册数量 | 符合条件的机构 | ZIP SHA-256 |
| --- | ---: | ---: | --- |
| [豁免报告顾问 ERA](https://www.sec.gov/files/investment/data/other/information-about-registered-investment-advisers-exempt-reporting-advisers/ia120126-exempt.zip) | 6,900 | 4,684 | `1387a1077cf0905bdc4fafc92115e59efa52780c2dd878c01b683936c7929f9e` |
| [SEC 注册投资顾问](https://www.sec.gov/files/investment/data/other/information-about-registered-investment-advisers-exempt-reporting-advisers/ia120126.zip) | 17,277 | 2,868 | `e8f8dd0e02c07abe39442e3a9f095ee9b8af8f27d7e5f8c7187188a31474bcd4` |

## 纳入和去重

1. 选取 `Firm Type` 为 ERA 且 `SEC Current Status` 为 `ERA - Active` 的豁免报告顾问，或类别为 Registered 且状态为 `Approved` 的注册顾问。暂准登记的 292 家不计。豁免报告顾问与 SEC 注册投资顾问具有不同的监管身份。
2. 使用 [Form ADV Part 1A 的 Schedule D 7.B(1)](https://www.sec.gov/files/formadv-part1a_1.pdf#page=53) 在官方月报名册中的汇总字段。要求 `7B` 为 Y 且 `Count of Private Funds - 7B(1)` 大于零。至少一个类别同时符合 `Any VC Funds` 或 `Any PE Funds` 为 Y 及相应 `Total number of VC funds` 或 `Total number of PE funds` 为正数。仅报告其他类别的投顾排除在外。名册未单列 private credit，未根据机构名称推断债权投资。
3. 每条使用机构 CRD 编号作为主键与 IAPD 详情页查询依据。7,552 个独立机构编号包含 2,937 个只披露 VC、4,237 个只披露 PE、378 个两类均披露的机构，此处仅比较这两类。两类均披露时归入 VC 一次，`basis` 同时说明两类。计数表示登记主体数，同一品牌下的不同法人可能分别在册。[160523](https://adviserinfo.sec.gov/firm/summary/160523) 与 [160754](https://adviserinfo.sec.gov/firm/summary/160754) 均名为 RIVERSIDE PARTNERS, LLC，但组织登记州及 SEC 注册编号均不同，故保留两条。8 个独资经营的投顾以机构 CRD 入列。基金载体、基金份额、LP 名单和员工记录均不作为单独一条。
4. 从 `Main Office Country` 映射办公室国家或地区代码，共 69 个明确地区。778 条未披露或无法确认的地区留空。SEC 已提示该列可能缺值。办公室地点不能证明可投资的目标市场。
5. 从申报网站字段保留 2,591 个 HTTPS 首页地址，跳过非 HTTPS、主要社交媒体、深层路径和带有查询参数的链接。网站由申报方填报，未逐一确认在线状态及当前所有权。保留申报实体法定名称，舍弃个人电话、邮箱、住址、街道、邮编及联系人。

## 对创业者的适用边界

月报名册可以证明该登记实体披露了相应类别的基金顾问关系。母基金、联接基金及转委托关系可能包含在汇总中。申报信息无法确定当前可投资金额、是否接受直投、具体投资阶段、募资状态、是否开放申请或是否适合特定创业者。不得将这些机构批量列为已验证创业项目推荐，也不能据此声称 SEC 背书、承诺投资或许可外联。

## 复跑与使用条件

在仓库根目录使用 Python 3.9+、系统 curl 和标准库。命令只更新 `research/registry/sec.json` 和受限本地缓存 `.local/registry/sec/`。

```sh
python3 scripts/registry-sec.py --offline
python3 scripts/registry-sec.py
```

第一条使用已缓存的索引与 ZIP，第二条刷新索引，选择两个名册均已发布的最近月份，复用同名 ZIP。原始 CSV 不解压到公开目录。脚本采用可识别的 Pinebrief 研究工具标识，逐次顺序请求，每次请求前等待 1.2 秒，拒绝继续处理 HTTP 访问错误，禁止未经授权的站点和访问限制规避。未逐条抓取个人或机构详情页。

[SEC 网站使用说明](https://www.sec.gov/about/webmaster-frequently-asked-questions)说明政府创作内容和 EDGAR 公开申报内容可免费访问及复用。本批仅摘录 SEC 官方月报的公开事实并提供出处，未推定 IAPD 或 FINRA 的第三方内容、商标和其他素材获得同等授权。遵循 [SEC 公平访问规定](https://www.sec.gov/about/privacy-information)。原始压缩包仅供本地核对，含产品不需要的字段，不应公开分发。
