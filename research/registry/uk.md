# UK company identity evidence

Source: [Companies House Free Company Data Product](https://download.companieshouse.gov.uk/en_output.html), [UK SIC list](https://resources.companieshouse.gov.uk/sic/). Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). This is an independent extract with no government endorsement.

We retain only companies recorded as Active with the first self-declared SIC 64303 (venture and development capital), no dissolution date, no dormant accounts, no explicit dormant/non-trading SIC elsewhere and no overdue accounts or confirmation statement shown at the snapshot date. Names identifying obvious nominees, special vehicles and similar structures are excluded. Search by official company number. Legal registration and self-reported activity cannot establish regulatory authorisation, available capital, current dealmaking, or a focus on UK startups. Some entities have not filed accounts yet. They are discovery leads only. No addresses, officers or contact data are retained.

Refresh via `python3 scripts/registry-uk.py --refresh` or rebuild locally via `python3 scripts/registry-uk.py`. The archive stays outside version control. Official records and identifiers may be checked on each company's free register page.
