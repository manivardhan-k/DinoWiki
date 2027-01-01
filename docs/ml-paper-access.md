# Open-access paper audit · December 4, 2026

The existing bibliography contains eleven DOI papers. The article titles and authors were checked against publisher deposits. Five articles returned HTTP 200 from Europe PMC with a matching DOI, a JATS body and an explicit reusable license. This meets the five-paper gate. Eligibility here covers the local noncommercial experiment. This audit stored no full text.

| Existing bibliography record | DOI | Machine-readable text and rights | Decision |
|---|---|---|---|
| Hutchinson et al., 2011 | 10.1371/journal.pone.0026037 | CC BY 4.0, [JATS PMC3192160](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC3192160/fullTextXML) | Eligible. The [2014 correction](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0097055) affects growth and mass inputs and figure 6. Withhold affected passages until reconciled. |
| Farke et al., 2009 | 10.1371/journal.pone.0004252 | CC BY 4.0, [JATS PMC2617760](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC2617760/fullTextXML) | Eligible |
| Bell et al., 2022 | 10.1038/s42003-022-03749-3 | CC BY 4.0, [JATS PMC9374759](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC9374759/fullTextXML) | Eligible |
| Johnson-Ransom et al., 2026 | 10.1002/ar.70126 | CC BY 4.0, [JATS PMC13644910](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC13644910/fullTextXML) | Eligible |
| Erickson et al., 2015 | 10.1126/sciadv.1500055 | CC BY-NC 4.0, [JATS PMC4640618](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC4640618/fullTextXML) | Eligible for the local noncommercial experiment |
| Boeye et al., 2026 | 10.1098/rsos.252139 | CC BY 4.0 version of record in [Crossref](https://api.crossref.org/works/10.1098%2Frsos.252139). [Publisher HTML](https://royalsocietypublishing.org/rsos/article/13/2/252139/480521/Evidence-of-bird-like-foot-function-in) and PDF checks returned 403. | Access unresolved, excluded from five |
| Cullen et al., 2023 | 10.1126/science.abo7877 | [PubMed](https://pubmed.ncbi.nlm.nih.gov/36996202/) reports an AAAS exclusive license. Open reuse permission unverified. | Exclude |
| Snively and Russell, 2007 | 10.1002/ar.20563 | [Article record](https://pubmed.ncbi.nlm.nih.gov/17654673/) and standard Wiley terms. Open reuse permission unverified. | Exclude |
| Bell et al., 2017 | 10.1098/rsbl.2017.0092 | Readable [PMC5493735](https://pmc.ncbi.nlm.nih.gov/articles/PMC5493735/). No qualifying article-level license verified. | Exclude |
| Scannella et al., 2014 | 10.1073/pnas.1313334111 | Readable [PMC4104892](https://pmc.ncbi.nlm.nih.gov/articles/PMC4104892/). No qualifying article-level license verified. | Exclude |
| Horner and Goodwin, 2006 | 10.1098/rspb.2006.3643 | Readable [PMC1635501](https://pmc.ncbi.nlm.nih.gov/articles/PMC1635501/). No qualifying article-level license verified. | Exclude |

For each subsequently ingested source, preserve authors, title, retrieval date, source URL, exact license, content hash, section and paragraph. Keep passage text and generated files outside Git and identify literature as supplementary. Article reuse conditions vary across the archive. [PMC Open Access Subset](https://pmc.ncbi.nlm.nih.gov/tools/openftlist/)

## December 5 passage freeze

The December 5 freeze included 75 passages from five allowlisted articles in the local paper cache. Each DOI, PMCID, article-level license and file SHA-256 was verified. The frozen metadata stores the authors, bibliography ID, source URL, license, XML digest, section ID, direct paragraph number, character offsets and passage digest. Local access receipts store the retrieval times. Full texts and extracted passages stay in the ignored local cache and artifact directories. [Frozen passage metadata](../services/ml/sources/paper-passages.json)

| Article | Included passages |
|---|---:|
| Hutchinson et al. (2011) | 2 |
| Farke et al. (2009) | 12 |
| Bell et al. (2022) | 15 |
| Johnson-Ransom et al. (2026) | 29 |
| Erickson et al. (2015) | 17 |

The 75 passages in that freeze came from the main scientific sections. Selection requires the associated dinosaur's genus or abbreviated species name in each excerpt, except for the two manually cleared background paragraphs at the start of Hutchinson's Introduction. The extractor skips figure, table and quoted blocks. Every excerpt resolves back to its original section and offsets in the whitespace-normalized paragraph. Both pinned tokenizers measured at most 180 subwords per excerpt. A paper's association with an atlas taxon identifies the source of the search result. Its text stays unreviewed.

## December 12 measurement sources

The December 12 snapshot held 564 records from 14 publications. The added sources include quantitative work on Dreadnoughtus, Spinosaurus and Stegosaurus. Selected journal tables supply model and specimen identifiers, column labels, units and values. The records list the original table and row. Hutchinson's growth analysis remains excluded. Jane's measurements are available for explicitly named questions about the historical study, and newer work assigns the specimen to Nanotyrannus. [Hutchinson correction](https://doi.org/10.1371/journal.pone.0097055) · [Jane reassessment](https://doi.org/10.1038/s41586-025-09801-6)

DinoWiki credits the [Benson et al. workbook](https://plos.figshare.com/articles/dataset/_Rates_of_Dinosaur_Body_Mass_Evolution_Indicate_170_Million_Years_of_Sustained_Ecological_Innovation_on_the_Avian_Stem_Lineage_/1017672) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [article](https://doi.org/10.1371/journal.pbio.1001853) carries its own [CC0 statement](https://creativecommons.org/publicdomain/zero/1.0/). The workbook provides body mass estimates from limb-bone scaling. The local source records the original workbook digest, sheet and row numbers. The import matches exact scientific names and uses the numeric cells in columns C and D of the Mass estimates sheet. It includes 43 rows that match 35 sourced profiles and preserves the spread across reported specimens and model assumptions. The estimates are separate from direct fossil measurements. [Benson et al. Dataset S1](https://doi.org/10.1371/journal.pbio.1001853.s011)

## December 13 growth and preserved skin sources

The December 13, 2026 freeze contains 624 passages and data entries from 15 articles and one dataset and supplies the current paper corpus. The two new articles add 19 passages to the preceding 605-passage snapshot. The article XML, license, section or table locators and passage digests are pinned in the local freeze. Both articles use CC BY 4.0. [Frozen passage metadata](../services/ml/sources/paper-passages.json)

- The Mussaurus growth study includes selected text and central mass estimates from Table 1. The extracted values retain the life stage, estimation method and unit. The study models mass and walking posture in hatchlings and older animals. The table provides no measurement for a whole egg. [Otero et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6527699/)
- The Borealopelta paper documents fossil skin and horn sheaths around armor on the back of specimen TMP 2011.033.0001. The dossier bounds that observation to the preserved surface. [Brown 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5712211/)

## December 18, 2026 · PubMed Central downloads

The December 4 table records the historical Europe PMC audit. Current downloads use the [PubMed Central OAI-PMH API](https://pmc.ncbi.nlm.nih.gov/tools/oai/) for all 15 XML records. The six migrated records are PMC3192160, PMC2617760, PMC9374759, PMC13644910, PMC4640618 and PMC2762616. The downloader checks article identity, DOI, license and access receipts. The build verifies the complete pinned XML after accounting for the OAI response timestamp.

The PMC edition of Erickson et al. omits section IDs, so the reader preserves the original section numbers in document order. In Bell et al. and Erickson et al., the extractor omits trailing figures and a displayed equation that the prior XML placed outside paragraphs. The migration reproduced the same 624 passages, including the same text, section and paragraph locators, offsets and content hashes. The workbook remains a separate source. See [setup and cache locations](../services/ml/README.md).

## Dreadnoughtus archive metadata

PubMed Central updated the `pmc-last-change` event for [Lacovara et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC5385829/) from April 15, 2017 to December 29, 2026. Comparing the cached and fresh XML showed that only this event and the OAI response timestamp differed. The [importer](../services/ml/dinowiki_ml/papers.py) accounts for that exact event in memory for PMC5385829 alone. The full XML must still reproduce the original digest. The downloaded files, access receipts, article text and passage manifest stay intact.
