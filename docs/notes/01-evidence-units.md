# Why a search result has a source key

A name, a measurement and a reviewed claim can all contain the word “skin”. The atlas treats them differently. A name can take a reader to a taxon. A claim can also supply the words, source references and limits of a scientific answer.

A claim key records the taxon, the claim ID and the version of its dossier. Two dossiers can reuse a claim ID safely. Keeping the limitation in the same search item as the statement preserves context when a reader opens the result. A checksum over the source JSON detects a changed review. Until the index is rebuilt, the service can tell the reader that its evidence is out of date.

The catalog stays usable when Python is stopped because the existing name search and static pages already have their data.
