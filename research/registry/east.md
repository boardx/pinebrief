# East Asian investor registry evidence

Pinebrief retrieved and filtered official tables on 25 December 2026 UTC. This is a derived research directory. The agencies do not endorse it. A register entry describes a filing or business registration and cannot establish current fundraising appetite, check size, or eligibility for a specific founder.

## Japan

Pinebrief adapted the [Financial Services Agency of Japan, Specially Permitted Businesses for Qualified Institutional Investors, List I](https://www.fsa.go.jp/menkyo/menkyoj/tokurei.html) under the [FSA website rules and Public Data License 1.0](https://www.fsa.go.jp/rules/index.html). The [notifier table](https://www.fsa.go.jp/menkyo/menkyoj/tokurei/011.xlsx) has 4,708 filings dated 31 October 2026. Each qualifying corporate notifier must also match the [fund activity table](https://www.fsa.go.jp/menkyo/menkyoj/tokurei/012.xlsx) by exact legal name and regional bureau. We excluded names and numbers on the 30 November 2026 lists of [abolition orders](https://www.fsa.go.jp/menkyo/menkyoj/tokurei/021.xlsx) and [unreachable firms](https://www.fsa.go.jp/menkyo/menkyoj/tokurei/03.xlsx).

- A Japanese entity with a 13-digit corporate number, a listed office, affirmative management status and no administrative disposition reported must disclose investment management of at least one venture or buyout fund. Private placement alone is insufficient. An entity managing both types appears once under VC.
- The unit is the **notifier**, keyed by corporate number. Individual filers, joint filings, numbered vehicles, obvious special-purpose entities, fund-only listings and identified series entities are excluded. Name normalization removes full-width typography and phonetic annotations. Only simple HTTPS company URLs provided by the FSA are retained. Corporate affiliates can have separate registrations.
- Result of this filter was 573 legal entities, comprising 441 VC and 132 buyout firms. The source is a notice regime, not an approval of investment quality.

## Taiwan

經濟部商業發展署 2026 年 12 月 17 日 [公司登記（依營業項目別）－創業投資業 H202010](https://data.gov.tw/dataset/179572)及[公司登記（依營業項目別）－私募股權投資業 H204010](https://data.gov.tw/dataset/179566)。此開放資料依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)進行公眾釋出，使用者於遵守該條款各項規定之前提下得利用之。本名錄由 Pinebrief 篩選、去重及整理。

Pinebrief adapted the 17 December 2026 company registrations of Taiwan’s Ministry of Economic Affairs, Administration of Commerce, under the [Open Government Data License v1.0](https://data.gov.tw/license). Keep the source, date, agency, license and modification notice with the derived records.

- The H202010 file contains 23,330 entries and H204010 contains 824, including deregistrations and operating companies with secondary investment activities. We do not count either file wholesale.
- The industry code on the official business list determines the classification. Require current approved incorporation (核准設立), positive paid-in capital for stock corporations or registered capital for limited companies, and a matching specialist corporate title. Exclude advisory names, numbered vehicles and fund titles. Deduplicate by the eight-digit unified business number and normalized company name.
- The filter retained 414 companies, 413 VC and one PE. Registration and capital are weaker evidence than a named managed investment. The operating tax register was unavailable during the run. A business registration does not confirm current operations or the last investment date. These companies should remain distinguishable from reviewed or currently deploying investors.

## South Korea

Pinebrief adapted the Korea Institute of Startup & Entrepreneurship Development (KISED) [TIPS investment operator CSV](https://www.data.go.kr/data/15048987/fileData.do), effective 2 June 2026. Its [data portal license](https://www.data.go.kr/ugs/selectPortalPolicyView.do) is marked 이용허락범위 제한 없음 (unrestricted). The [TIPS program FAQ](https://jointips.or.kr/support/faq) describes how operators invest or commit to invest in the startups they recommend. The operator role is tagged as an accelerator for the investment and incubation function, even where the underlying organization is a university affiliate, corporation, VC, or foundation.

The public download action supplies metadata, then checks the portal's file limit. The importer stops if the server refuses the request, requires verification, or returns an ambiguous result. The successful download explicitly returned that no verification was required. The CSV had 122 unique operators with specialization and location fields. We omitted the existing Sopoong Ventures, Antler and 500 Global profiles or their Korean affiliates, leaving 119 rows. The lookup key combines the dataset ID, effective date and row number. The public search name is the original Korean operator name. The June roster does not guarantee that the operator can submit new recommendations now.

## Limits and refresh

The [AMAC terms, section 3](https://www.amac.org.cn/gyxh/flsm/202310/t20231016_23604.html) and [Japan Venture Capital Association terms](https://jvca.jp/guidelines) restrict commercial reuse. We imported no rows from those sites. No aggregate market totals or fund vehicles were used to enlarge the result.

Run `python3 scripts/registry-east.py --download` from the repository root to fetch the public Excel and CSV sources, or `python3 scripts/registry-east.py` to regenerate from the cached release in `.local/registry/east/`. Python 3 and curl suffice. The tables change at stable URLs. Compare dates, counts, licenses and vehicle filters on refresh. Keep raw registries local. They contain fields such as addresses and officer names that the directory intentionally omits.
