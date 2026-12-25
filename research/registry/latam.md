# Latin American private-capital manager references

Observed 25 December 2026 UTC. These are three association directories, with no publication date attached to each individual entry.

| Directory | Inclusion evidence | Initial count |
| --- | --- | ---: |
| [Brazilian Private Equity and Venture Capital Association (ABVCAP)](https://abvcap.com.br/sobre/membros/) | The full Gestores section contains discretionary managers of third-party capital under the [association’s membership definitions](https://abvcap.com.br/torne-se-um-membro/). The reviewed selection excludes service providers, LPs and the separate emerging manager section. The category can include other alternative strategies. | 57 |
| [Argentine Private Equity, Venture and Seed Capital Association (ARCAP)](https://arcap.org/miembros/) | Members listed within Capital Privado, Capital Emprendedor or Capital Semilla. Names are reviewed public directory labels identified by their logo filenames within the relevant investment category. The provider section, unidentifiable images and individual fund vehicles are excluded. | 32 |
| [Chilean Venture Capital Association (ACVC)](https://acvc.cl/miembros/socios/) | The Socios section explicitly covers venture, corporate venture and family-office investors in startups. Each reference links to a member profile. Category is private capital because the listing does not consistently distinguish the three types. | 25 |

Only reviewed names, publicly listed site links, our category labels and source references are retained. No individual names, personal contacts, logos or association descriptions are reproduced. No open redistribution license was identified for these association pages. Treat the file as internal research and verify reuse rights before bulk public distribution. Attribution alone does not confer a license. Rights to the respective directories and marks remain with their owners.

The Brazilian CVM [fund register](https://dados.cvm.gov.br/dataset/fi-cad) and [FIP four-month filings](https://dados.cvm.gov.br/dataset/fip-doc-inf_quadrimestral) were also researched. Direct downloads returned HTTP 403. No CVM records were imported. None of the association entries certifies regulatory registration, an operating FIP, independence from a parent company, a currently open investment mandate or geographic eligibility. Office jurisdiction remains empty because association membership does not establish that fact. The manager or brand is the unit of observation. Similar names and overlapping legal structures may require additional review across datasets.

Refresh from the repository root using Python 3.9 or later and curl.

```sh
python3 scripts/registry-latam.py
python3 scripts/registry-latam.py --offline
```

The first command retrieves the three public HTML directories into `.local/registry/latam/`. The second rebuilds from the local snapshots using their UTC retrieval dates. The script matches a reviewed allowlist in each category, deliberately omits previously identified SEC overlaps, and stops on unexpected record loss or duplicate IDs. Review changes in association rules, ownership and names before releasing revisions.
