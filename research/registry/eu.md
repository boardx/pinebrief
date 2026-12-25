# 欧洲私募基金管理机构名录

本次按 2026 年 12 月 25 日 UTC 的公开记录筛选。545 家法律实体分布在 18 个注册地。每家均有可核对的监管记录，并在欧洲证券及市场管理局（ESMA）登记为至少一只有效基金的外部管理人。登记有效与基金存续无法证明目前接受新项目、团队有投资决策权或仍有可用资金。注册地仅供查找主体，不能推断投资地域。

| 监管来源 | 数量 | 检索编号和时间 |
| --- | ---: | --- |
| ESMA Registers | 375 | `ref` 为监管记录的 `docId`，链接指向详情。日期沿用该管理人记录上次更新日。 |
| 西班牙 CNMV | 81 | `ref` 为 SGEIC 登记号，详情链接使用官网的公司识别码。表内登记日期反映首次登记，故采用本次观察日。 |
| 法国 AMF | 89 | `ref` 为 AMF 批准号，可在官方 CSV 中查找。数据发布日为 2026 年 12 月 24 日。 |

## 数据依据和筛选

- [ESMA 实体登记簿](https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_upreg)和[ESMA 基金登记簿](https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_funds)提供公开的[机器读取接口和字段说明](https://registers.esma.europa.eu/publication/helpApp)。本次读入 510 条欧洲风险投资基金管理人及社会创业基金管理人登记，468 条状态有效。基金侧共 1,444 条登记，978 条符合有效和外部管理两项要求。以公司本国、规范化名称及同一监管框架交叉核实，只保留有效总公司记录，按管理人国家编号与法定名去重。若同一主体跨两个框架，优先保留风险投资资格。365 家为 `vc`，10 家为 `impact`。排除部分身份有疑义的管理平台、行政服务商和疑似产品载体，详见脚本中的审慎排除名单。
- [西班牙 CNMV 的封闭式投资实体管理公司名册](https://www.cnmv.es/portal/consultas/listadoentidad?id=4&lang=en&tipoent=0)列出 167 家 SGEIC。另查 ESMA 按西班牙管理人所在地列出的基金。以 SGECR 国家登记号核对有效外部管理关系，避免更名、标点或公司形式变动造成重复。若 ESMA 记录仍用旧名，保留 CNMV 所列现名。剔除疑似外包管理和明显地产专营主体。此类机构统一标为 `private`。
- [法国 AMF 现行持牌管理公司数据](https://www.data.gouv.fr/datasets/liste-des-societes-de-gestion-de-portefeuille-sgp-agreees-par-lamf)共 664 家。按批准号合并活动和金融工具行，只保留营业中、法国注册、具有另类基金管理及未上市工具投资权限的机构。排除同时具有上市证券、UCITS、房地产、应收账款、其他不明确工具权限或特定限制的记录。116 家通过初筛，89 家通过 ESMA 同名法国管理人实际外部管理有效基金的复核。这一组合证明管理资格和管理活动，不能验证每只基金的具体底层持仓，故统一标为 `private`。
- 数据描述的是法律主体，同一品牌下不同法人可能分别出现。跨来源仅在注册地相同且规范化名称一致，或本国监管编号相符时合并。不同拼写、变更和报告滞后可能造成遗漏。ESMA 记录更新时间可早于本次核查。机构网站仅采用监管数据中明确给出的 HTTPS 链接。第三方网站归属、申请入口、投资偏好和轮次须另查。

## 来源标示及使用条件

Pinebrief 筛选、交叉匹配并整理了官方登记资料。原始数据均可向各发布机构免费获取。任何监管机构均未对 Pinebrief 或所列机构作背书。

- 按 [ESMA Registers 使用声明](https://registers.esma.europa.eu/publication/legalNoticePage)明确注明原始来源与筛选处理方式，区分官方资料和产品分析。收费材料应提醒用户可免费获取原始记录。不得擅用标志或暗示认可。
- 按 [CNMV 使用说明](https://www.cnmv.es/portal/utilidades/notalegal?lang=en)，忠实保留其名称和登记号，官网链接在独立窗口中单独展示。收费使用时，在付款前及每次提供相关资料时提示可从 CNMV 免费获得原始信息。
- 法国 AMF 通过 [data.gouv.fr](https://www.data.gouv.fr/datasets/liste-des-societes-de-gestion-de-portefeuille-sgp-agreees-par-lamf)按 Licence Ouverte 2.0 发布。注明来源和最新发布日期，保持原意，并随官方数据更新。脚本只提取机构级字段。

## 更新及复现

使用 Python 3.9 或以上版本和 curl，在项目根目录执行。原始数据仅保存在被忽略的 `.local/registry/eu/`，不得将原始文件作为公开下载。脚本只发起匿名 HTTPS 读取请求。

```sh
python3 scripts/registry-eu.py
python3 scripts/registry-eu.py --cached
```

第一条命令更新官方快照并生成 `research/registry/eu.json`。第二条仅从现有快照复算。脚本在分页数、记录数、许可或重要字段异常时停止，保留原发布文件。复核结果规模后再更新此处日期和数量。ESMA [迁移通知](https://registers.esma.europa.eu/publication/helpPage?page=transition)指出实体目录计划在 2027 年第一季度末迁移，届时须检查接口和详情链接。
