# 亚太私募与创业投资机构名录

2026 年 12 月 25 日 UTC 查阅 8 类公共来源，筛选 275 家机构。134 家列为风险投资类，133 家列为私募投资类，8 家为天使网络。授权资格、名录列示、接受新项目和投资意愿是不同事实。仅将公开记录用于查找机构和回到原始证据。未对剩余资金、单笔支票、可投阶段或特定创业者资格作出判断。

## 来源和筛选

| 来源 | 收录数 | 证据与筛选方法 |
| --- | ---: | --- |
| 澳大利亚 [ESVCLP](https://business.gov.au/Grants-and-Programs/Early-Stage-Venture-Capital-Limited-Partnerships/List-of-Early-Stage-Venture-Capital-Limited-Partnerships) 和 [VCLP](https://business.gov.au/grants-and-programs/venture-capital-limited-partnerships/list-of-venture-capital-partnerships) | 71 + 34 | 两页 dcterms.date 均为 2026-12-23。只读取已登记且有资本的首张表，从 158 和 127 条合伙登记逐项核对管理机构名称。排除有条件登记、关联不明的管理载体、重复产品及不同时期的同一品牌。名称为管理品牌，ref 是用于核实的代表性合伙登记编号，不能当成管理人牌照。VCLP 投资阶段较广，统一归 private。 |
| 印度 [Startup Telangana](https://startup.telangana.gov.in/investors/) | 61 | 从政府创业投资人目录按机构去重，要求列有印度运营城市。限定在已审查的投资机构名单，排除顾问、银行、大学、产品载体、资料不明和境外记录。另据 [Hyderabad Angels](https://hyderabadangels.in/)、[The Chennai Angels](https://www.thechennaiangels.com/) 和 [O2 Angels](https://www.o2angels.net/) 自有页面明确的成员投资及联合投资机制区分天使组。 |
| 印尼 [OJK 2026 年 8 月融资公司与风投机构名录](https://ojk.go.id/id/kanal/iknb/data-dan-statistik/direktori/lembaga-pembiayaan/Documents/Direktori%20Lembaga%20Pembiayaan%20dan%20PMV%20Agustus%202026.pdf) | 46 | 根据第 15–19 页的 Modal Ventura 或 Modal Ventura Syariah 业务类别、许可号和机构名核对 47 条记录。[OJK 公告](https://ojk.go.id/id/berita-dan-kegiatan/pengumuman/Pages/OJK-Cabut-Izin-Usaha-Perusahaan-Modal-Ventura-PT-Porto-Ventura-Kapital.aspx)已撤销 Porto Ventura Kapital 许可，予以排除。asOf 使用名录归属月份末日，具体许可状态请复查。当地风投融资也可能是非股权工具。 |
| [NZ Growth Capital Partners](https://www.nzgcp.co.nz/start-up-resources/funding) 与 [Angel Association New Zealand](https://www.angelassociation.co.nz/listings/) | 17 + 5 | 仅选 NZGCP 标为 Venture Capital 的投资机构和 AANZ 具名天使小组详情页。去掉产品、协会、服务商和已在澳洲收录的同品牌。NZGCP 面向新西兰企业，不能由此推断办公地点。 |
| [Malaysian Private Capital Association](https://mpca.org.my/ordinary-members/) | 26 | 提取普通会员中的已审查私募投资机构。排除准会员、公共服务机构和仅有 LP 角色的基金。办公室按该条目所列城市辨别。 |
| [Vietnam Private Capital Agency](https://www.vpca.vn/our-members) | 15 | 仅保留投资机构，排除法律、会计、公共部门、科技供应商、战略合作伙伴和已在 MPCA 目录中的机构。未推断办公室辖区。 |

未公布生效日的页面用本次观察日期。除澳洲合伙编号和印尼许可号外，ref 为原始机构名。31 条未核实办公辖区的记录保留空值。89 条含来源明确列出的 HTTPS 官网。公开网页资料可能滞后，合并、更名、撤销许可和新公司登记都可能改变结果。同一机构的办公地、注册地和投资地域各自独立。

## 使用条件

- 澳洲政府资料署名 © Commonwealth of Australia 2020。根据[版权页](https://business.gov.au/legal-notices/copyright)的 [CC BY 3.0 AU](https://creativecommons.org/licenses/by/3.0/au/) 条款进行筛选、整理和合并。未收录徽标、第三方投资介绍或图片。
- [印尼 OJK 使用条款](https://ojk.go.id/en/Pages/syarat-dan-kondisi.aspx)允许在完整标明来源时引用。每条记录均附原始文件、页码和许可号。监管机构未对 Pinebrief 或相关投资机构背书。
- 其他页面为无登录的公开查询页，未确认开放的整库再发布许可。仅记录机构身份、原始链接和自行撰写的入选依据，未转载介绍、名称以外的联系人信息、地址、图片或标识。未使用新加坡 MAS 或 SVCA 的名录，前者限制复制和深链，后者限制内容再分发。
- 原始文件留在未纳入版本控制的本机缓存中。部分政府目录含个人联系信息，不应上传、提交或对外提供缓存。

## 刷新与验证

在仓库根目录使用 Python 3.9 或以上版本，依赖 requests 和 PyMuPDF。执行 `python3 scripts/registry-apac.py --refresh` 从上述公开页面下载文件，或执行 `python3 scripts/registry-apac.py` 从本机缓存重建。程序仅使用 `.local/registry/apac/` 中对应的文件。刷新时应更新经过复核的白名单、观察日期、OJK 月报文件和撤销许可清单，不能只将时间戳改为当前日期。表格布局、清单规模或唯一性校验失败时停止输出。任何变化都需复核入选依据。
