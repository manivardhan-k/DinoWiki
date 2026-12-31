"""Bounded public lookups. Only names and selected topic words leave the reader."""
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass
from html.parser import HTMLParser
from http.client import HTTPException
import json
import re
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

PBDB = "https://paleobiodb.org/data1.2/taxa/list.json?"
OCCURRENCES = "https://paleobiodb.org/data1.2/occs/"
NHM = "https://www.nhm.ac.uk/discover/dino-directory/"
WIKI = "https://en.wikipedia.org/w/"
PMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?"
POOL = ThreadPoolExecutor(max_workers=8, thread_name_prefix="public-evidence")


@dataclass(frozen=True)
class Passage:
    kind: str
    body: str
    source: str
    url: str
    credit: str


@dataclass
class Findings:
    records: list[Passage]
    confirmed: bool
    unavailable: bool = False


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(url: str) -> str:
    request = Request(url, headers={"User-Agent": "DinoWikiLocal/1.0 (educational evidence search; local preview)"})
    with build_opener(NoRedirects).open(request, timeout=5) as response:
        data = response.read(1_500_001)
        if len(data) > 1_500_000:
            raise ValueError("source exceeded size limit")
        return data.decode("utf-8")


def paleodb(name: str) -> list[Passage]:
    rows = json.loads(read(PBDB + urlencode(dict(name=name, show="attr,class,app,ecospace,parent,phylo",
                                                vocab="pbdb", limit=10))))["records"]
    row = next((r for r in rows if r.get("taxon_name") == name and r.get("accepted_name") == name
                and r.get("taxon_rank") in ("genus", "species") and r.get("is_extant") == "extinct"), None)
    if not row:
        return []
    parents = json.loads(read(PBDB + urlencode(dict(name=name, rel="all_parents", vocab="pbdb", limit=100))))["records"]
    if "Dinosauria" not in {r.get("taxon_name") for r in parents}:
        return []
    url = "https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=" + str(int(row["taxon_no"]))
    family = row.get("family") or ""
    classification = f'{name} is an extinct dinosaur {row["taxon_rank"]}'
    if re.fullmatch(r"[A-Z][a-z]+idae", family):
        classification += f" in the family {family}"
    facts = {
        "Classification": classification + ".",
        "Diet": row.get("diet"), "First fossil interval": row.get("early_interval"),
        "Named by": row.get("taxon_attr"), "Habitat": row.get("taxon_environment"),
    }
    return [Passage(k, v, "Paleobiology Database", url, "Taxonomic record")
            for k, v in facts.items() if v and not v.startswith("NO_")]


def localities(name: str) -> list[Passage]:
    params = dict(base_name=name, show="loc,time,strat", vocab="pbdb", limit=30)
    rows = json.loads(read(OCCURRENCES + "list.json?" + urlencode(params)))["records"]
    sites = {}
    for row in rows:
        accepted = row.get("accepted_name", "")
        if not (accepted == name or (" " not in name and accepted.startswith(name + " "))):
            continue
        if not (formation := row.get("formation")) or not row.get("occurrence_no"):
            continue
        state = row.get("state")
        place = ", ".join(filter(None, (formation, state)))
        if place in sites or len(place) > 160:
            continue
        url = OCCURRENCES + "single.json?id=" + str(int(row["occurrence_no"])) + "&vocab=pbdb&show=loc,strat,ref,coll"
        sites[place] = Passage("Locality", place, "Paleobiology Database · " + place, url,
                               accepted + " · Fossil occurrence " + str(row["occurrence_no"]))
        if len(sites) == 3:
            break
    return list(sites.values())


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = False
        self.parts = []
        self.countries = []
        self.country = False

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.country = "/dino-directory/country/" in (dict(attrs).get("href") or "")
        if tag in ("script", "style"):
            self.skip = True

    def handle_endtag(self, tag):
        if tag == "a":
            self.country = False
        if tag in ("script", "style"):
            self.skip = False

    def handle_data(self, data):
        if data.strip() and not self.skip:
            self.parts.append(" ".join(data.split()))
            if self.country:
                self.countries.append(self.parts[-1])


def museum(name: str) -> list[Passage]:
    genus = name.split()[0]
    url = NHM + genus.lower() + ".html"
    text = PlainText()
    text.feed(read(url))
    parts = text.parts
    if "Explore dinosaurs by:" not in parts:
        return []
    parts = parts[parts.index("Explore dinosaurs by:") + 1:]
    if not parts or parts[0].casefold() != genus.lower() or "Taxonomic details" not in parts:
        return []

    def value(key):
        if key + ":" not in parts:
            return ""
        pos = parts.index(key + ":") + 1
        return parts[pos] if pos < len(parts) else ""

    species = value("Type species").lower()
    if "Dinosauria" not in value("Taxonomy") or (" " in name and name.lower() not in
                                                  (species, genus.lower() + " " + species)):
        return []
    facts = {"Group": value("Type of dinosaur"), "Diet": value("Diet"),
             "Period": value("When it lived"), "Found in": ", ".join(dict.fromkeys(text.countries)) or value("Found in"),
             "Named by": value("Named by"), "Pronunciation": value("Pronunciation")}
    if facts["Named by"] and "Named by:" in parts:
        year = parts[parts.index("Named by:") + 2:][:1]
        if year and re.fullmatch(r"\(\d{4}\)", year[0]):
            facts["Named by"] += " " + year[0]
    if "Name meaning:" in parts and "Type of dinosaur:" in parts:
        meaning = " ".join(parts[parts.index("Name meaning:") + 1:parts.index("Type of dinosaur:")]).strip(" '\"‘’")
        if len(meaning) < 100 and meaning.casefold() != genus.casefold():
            facts["Name meaning"] = meaning
    for key, units in (("Length", ("m", "cm")), ("Weight", ("kg", "tonnes", "g"))):
        if key + ":" in parts:
            number = value(key)
            pos = parts.index(key + ":") + 2
            if re.fullmatch(r"[0-9.,– -]+", number) and pos < len(parts) and parts[pos] in units:
                facts[key] = "About " + number + " " + parts[pos]
    return [Passage(k, v, "Natural History Museum, London", url, "Dino Directory · " + genus)
            for k, v in facts.items() if v and len(v) <= 200]


def sentences(text: str):
    text = re.split(r"(?m)^== (?:References|See also|External links|Notes|Further reading) ==", text)[0]
    for line in text.splitlines():
        if line.startswith(("=", "*", "|")):
            continue
        line = re.sub(r"\s*\(\s*\)", "", line).replace("(; ", "(")
        for sentence in re.split(r"(?<!\b[A-Z]\.)(?<!\bet al\.)(?<=[.!?])\s+(?=[A-Z])", line.strip()):
            if 35 <= len(sentence) <= 520 and sentence.endswith((".", "!", "?")):
                yield sentence


DINOSAUR = re.compile(
    r"\b(?:dinosaur\w*|theropod\w*|sauropod\w*|ceratops\w+|ornithisch\w+|hadrosaur\w*|"
    r"tyrannosaur\w*|ankylosaur\w*|dromaeosaur\w*|stegosaur\w*|spinosaur\w*|ornithopod\w*)\b", re.I)


def encyclopedia(name: str) -> list[Passage]:
    genus = name.split()[0]
    # Some names (e.g. Dilong) also refer to unrelated subjects. Only use
    # a species redirect for a genus if the introduction identifies that genus.
    titles = [name] if name == "Dinosaur" else [name, genus + " (dinosaur)"]
    for search_title in titles:
        page = json.loads(read(WIKI + "api.php?" + urlencode(dict(action="query", format="json", formatversion=2,
            prop="extracts|info", explaintext=1, redirects=1, exlimit=1, titles=search_title))))["query"]["pages"][0]
        text = page.get("extract", "")
        intro = text.split("\n", 1)[0]
        title = page["title"].removesuffix(" (dinosaur)")
        exact = title in (genus, name)
        redirect = name == genus and re.fullmatch(re.escape(genus) + r" [a-z]+", title) and "genus" in intro
        if (page.get("ns") == 0 and (exact or redirect) and DINOSAUR.search(intro[:640])
                and re.search(r"\b" + re.escape(genus) + r"s?\b", intro[:130])
                and not re.search(r"may refer to|fictional|mythology|video game", intro, re.I)):
            break
    else:
        return []
    url = WIKI + "index.php?oldid=" + str(int(page["lastrevid"]))
    # Preserve section names for topic selection. Previously saved rows with
    # just the article name still work without re-fetching the article.
    records = []
    title = "Wikipedia · " + page["title"]
    chunks = re.split(r"(?m)^== ([^=\n]+) ==\s*$", text)
    for i in range(0, len(chunks), 2):
        heading = chunks[i - 1].strip() if i else ""
        if heading.casefold() in ("references", "see also", "external links", "notes", "further reading"):
            break
        source = title + (" · " + heading[:90] if heading else "")
        for body in sentences(chunks[i]):
            records.append(Passage("Excerpt" if records else "Overview", body, source, url,
                                   "Wikipedia contributors · CC BY-SA 4.0"))
            if len(records) == 500:
                return records
    return records


def topic_articles(keywords: tuple[str, ...]) -> list[Passage]:
    """Search introductions about the topic, separately from a taxon's own article."""
    pages = json.loads(read(WIKI + "api.php?" + urlencode(dict(
        action="query", format="json", formatversion=2, prop="extracts|info", explaintext=1,
        exintro=1, exlimit="max", generator="search", gsrnamespace=0, gsrlimit=5,
        gsrsearch=" ".join(keywords) + " dinosaur")))).get("query", {}).get("pages", [])
    records = []
    for page in pages:
        title, intro = page["title"], page.get("extract", "")
        if (title.startswith(("List of ", "Dinosaur (")) or title == "Dinosaur" or page.get("ns") != 0
                or re.search(r"\b(fictional|comics?|animated|film|cartoon|attraction|television|video game)\b", intro, re.I)
                or not re.search(r"dinosaur|prehistoric|fossil|palaeont|paleont|cretaceous|jurassic|triassic", intro, re.I)):
            continue
        url = WIKI + "index.php?oldid=" + str(int(page["lastrevid"]))
        records.extend(Passage("Excerpt", text, "Wikipedia · " + title, url, "Wikipedia contributors · CC BY-SA 4.0")
                       for text in list(sentences(intro))[:8])
    return records


def papers(name: str, keywords: tuple[str, ...]) -> list[Passage]:
    query = f'TITLE_ABS:"{name}" AND OPEN_ACCESS:y'
    if keywords:
        query += " AND (" + " OR ".join(f'TITLE_ABS:"{word}"' for word in keywords) + ")"
    hits = json.loads(read(PMC + urlencode(dict(query=query, format="json", resultType="core", pageSize=6))))
    results = []
    for paper in hits["resultList"]["result"]:
        pmcid = paper.get("pmcid", "")
        license = (paper.get("license") or "").lower()
        if license not in ("cc by", "cc0") or not re.fullmatch(r"PMC\d+", pmcid):
            continue
        text = PlainText()
        text.feed(paper.get("abstractText") or "")
        body = re.sub(r"\s+([.,])", r"\1", " ".join(text.parts))
        title = paper.get("title") or ""
        if not DINOSAUR.search(title + " " + body):
            continue
        if not re.search(r"\b" + re.escape(name) + r"s?\b", title + " " + body, re.I):
            continue
        authors = (paper.get("authorString") or "Article authors").rstrip(".").split(",")
        author = authors[0][:160] + (" et al." if len(authors) > 1 else "")
        credit = f'{author} · {paper.get("pubYear", "")} · {license.upper()}'
        for sentence in sentences(body):
            if name.lower() in (title + " " + sentence).lower():
                results.append(Passage("Study", sentence, title[:320], "https://pmc.ncbi.nlm.nih.gov/articles/" +
                                       pmcid + "/", credit))
    return results


def collect(name: str, keywords: tuple[str, ...], *, known: bool, fresh: bool = True) -> Findings:
    jobs = {POOL.submit(papers, name, keywords): "papers"}
    if name == "Dinosaur" and keywords:
        jobs[POOL.submit(topic_articles, keywords)] = "topic"
    if fresh:
        jobs[POOL.submit(encyclopedia, name)] = "article"
        if name != "Dinosaur":
            jobs[POOL.submit(museum, name)] = "museum"
            if not known:
                jobs[POOL.submit(paleodb, name)] = "database"
                jobs[POOL.submit(localities, name)] = "sites"
    done, pending = wait(jobs, timeout=11)
    for job in pending:
        job.cancel()
    sections = {}
    failed = bool(pending)
    for job in done:
        try:
            sections[jobs[job]] = job.result()
        except HTTPError as error:
            failed |= error.code != 404
        except (OSError, HTTPException, ValueError, KeyError, TypeError, IndexError, AttributeError):
            failed = True
    verified = known or bool(sections.get("museum") or sections.get("database"))
    rows = [row for source in ("museum", "database", "article", "papers", "topic", "sites") for row in sections.get(source, [])]
    return Findings(rows if verified else [], verified, failed)
