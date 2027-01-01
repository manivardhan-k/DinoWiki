"""Fetch and verify the approved PubMed Central articles for local passage research."""

import argparse
import fcntl
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

from .corpus import INDEX, ROOT, CorpusError, digest, load_sources, unique_by
from .embeddings import atomic_output

CACHE = INDEX.parent.parent / ".cache" / "papers-oai"
MAX_BYTES = 20 * 1024 * 1024
XLINK = "{http://www.w3.org/1999/xlink}href"
PAPERS = {
    "PMC3192160": ("hutchinson-2011-trex-mass", "10.1371/journal.pone.0026037", "by"),
    "PMC2617760": ("farke-2009-triceratops-combat", "10.1371/journal.pone.0004252", "by"),
    "PMC9374759": ("bell-2022-ceratopsian-skin", "10.1038/s42003-022-03749-3", "by"),
    "PMC13644910": ("johnson-ransom-2026-cranial-biomechanics", "10.1002/ar.70126", "by"),
    "PMC4640618": ("erickson-2015-triceratops-dentition", "10.1126/sciadv.1500055", "by-nc"),
    "PMC2762616": ("horner-goodwin-2009-pachycephalosaurus", "10.1371/journal.pone.0007626", "by"),
    "PMC5385829": ("lacovara-2014-dreadnoughtus", "10.1038/srep06196", "by-nc-sa"),
    "PMC4528471": ("bates-2015-dreadnoughtus", "10.1098/rsbl.2015.0215", "by"),
    "PMC9711522": ("sereno-2022-spinosaurus", "10.7554/eLife.80092", "by"),
    "PMC4605687": ("maidment-2015-stegosaurus", "10.1371/journal.pone.0138352", "by"),
    "PMC3290593": ("longrich-field-2012-torosaurus", "10.1371/journal.pone.0032623", "by"),
    "PMC3061882": ("eddy-clarke-2011-acrocanthosaurus", "10.1371/journal.pone.0017932", "by"),
    "PMC4387493": ("brassey-2015-stegosaurus-mass", "10.1098/rsbl.2014.0984", "by"),
    "PMC6527699": ("otero-cuff-2019-mussaurus", "10.1038/s41598-019-44037-1", "by"),
    "PMC5712211": ("brown-2017-borealopelta-coverings", "10.7717/peerj.4066", "by"),
}
OAI = "http://www.openarchives.org/OAI/2.0/"
# Server response times for the XML pinned in paper-passages.json.
OAI_RESPONSE_DATES = {
    "PMC3192160": b"2026-12-18T21:44:15Z",
    "PMC2617760": b"2026-12-18T21:44:16Z",
    "PMC9374759": b"2026-12-18T21:44:17Z",
    "PMC13644910": b"2026-12-18T21:44:18Z",
    "PMC4640618": b"2026-12-18T21:44:19Z",
    "PMC2762616": b"2026-12-18T21:44:19Z",
    "PMC5385829": b"2026-12-12T16:10:59Z", "PMC4528471": b"2026-12-12T16:10:59Z",
    "PMC9711522": b"2026-12-12T16:10:59Z", "PMC4605687": b"2026-12-12T16:10:59Z",
    "PMC3290593": b"2026-12-12T16:10:59Z", "PMC3061882": b"2026-12-12T16:10:59Z",
    "PMC4387493": b"2026-12-12T16:10:59Z", "PMC6527699": b"2026-12-13T22:57:47Z",
    "PMC5712211": b"2026-12-13T22:57:47Z",
}


def matches_frozen_envelope(pmcid: str, raw: bytes, expected_hash: str) -> bool:
    """Compare the whole response at its original timestamp, without rewriting the download."""
    original = OAI_RESPONSE_DATES.get(pmcid)
    header = re.match(rb"\s*<OAI-PMH\b[^>]*>\s*<responseDate>([0-9T:Z-]{20})</responseDate>", raw)
    if not original or not header:
        return False
    try:
        datetime.strptime(header[1].decode("ascii"), "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return False
    envelope = raw[:header.start(1)] + original + raw[header.end(1):]
    if digest(envelope) == expected_hash:
        return True
    if pmcid != "PMC5385829":
        return False
    # PMC changed only this history event on Dec 29. Restore that exact field
    # in memory and require every byte to match the original full XML digest.
    event = b'<event event-type="pmc-last-change"><date iso-8601-date="'
    revised = event + b'2026-12-29 23:04:55.930"><day>29</day><month>12</month><year>2026</year></date></event>'
    frozen = event + b'2017-04-15 00:07:24.950"><day>15</day><month>04</month><year>2017</year></date></event>'
    return digest(envelope.replace(revised, frozen, 1)) == expected_hash


def source_url(pmcid):
    return ("https://pmc.ncbi.nlm.nih.gov/api/oai/v1/mh/?verb=GetRecord"
            f"&identifier=oai:pubmedcentral.nih.gov:{pmcid.removeprefix('PMC')}&metadataPrefix=pmc")


def inspect_xml(raw, pmcid, bibliography):
    ref_id, doi, license_code = PAPERS[pmcid]
    if len(raw) > MAX_BYTES:
        raise CorpusError(f"{pmcid} exceeds the paper size limit")
    root = ET.fromstring(raw)
    if root.tag == f"{{{OAI}}}OAI-PMH":
        articles = root.findall(f".//{{{OAI}}}metadata/*")
        if len(articles) != 1 or articles[0].tag.split("}")[-1] != "article":
            raise CorpusError(f"{pmcid} lacks a unique archived article")
        root = articles[0]
        for element in root.iter():
            element.tag = element.tag.split("}")[-1]
    meta = root.find("./front/article-meta")
    body = root.find("./body")
    if meta is None or body is None or not body.findall(".//p"):
        raise CorpusError(f"{pmcid} lacks article metadata or body paragraphs")
    ids = {n.get("pub-id-type"): (n.text or "").strip() for n in meta.findall("article-id")}
    if ids.get("pmcid") != pmcid or ids.get("doi") != doi or bibliography[ref_id]["doi"] != doi:
        raise CorpusError(f"{pmcid} does not match the approved article and atlas reference")
    expected = f"https://creativecommons.org/licenses/{license_code}/4.0/"
    licenses = set()
    for license_node in meta.findall("./permissions/license"):
        for node in license_node.iter():
            for candidate in [node.get(XLINK), (node.text or "").strip()]:
                if candidate:
                    url = candidate.replace("http://", "https://").rstrip("/") + "/"
                    if url.startswith("https://creativecommons.org/licenses/"):
                        licenses.add(url)
    if licenses != {expected}:
        raise CorpusError(f"{pmcid} article-level license differs from the approved license")
    return root, expected


def verified_article(cache: Path, pmcid: str, receipt: dict, bibliography):
    raw = (cache / f"{pmcid}.xml").read_bytes()
    ref_id, doi, _ = PAPERS[pmcid]
    if (receipt["pmcid"] != pmcid or receipt["doi"] != doi or receipt["source_url"] != source_url(pmcid)
            or receipt["sha256"] != digest(raw) or receipt["byte_count"] != len(raw)
            or datetime.fromisoformat(receipt["accessed_at"]).tzinfo is None):
        raise CorpusError(f"{pmcid} differs from its access receipt")
    root, license_url = inspect_xml(raw, pmcid, bibliography)
    return root, {**receipt, "reference_id": ref_id, "license_url": license_url,
                  "title": bibliography[ref_id]["title"], "authors": bibliography[ref_id]["authors"]}


def download(request):
    """Retry transient PMC failures only. Content checks run once, outside this loop."""
    for delay in (10, 30, 60, 120, None):
        try:
            with urlopen(request, timeout=40) as response:
                return response.read(MAX_BYTES + 1)
        except (HTTPError, TimeoutError, ConnectionError) as error:
            if isinstance(error, HTTPError):
                error.close()
                if error.code not in (408, 429, 500, 502, 503, 504):
                    raise
            if delay is None:
                raise
            print(f"PMC request failed ({error}). Retrying in {delay}s.", flush=True)
            time.sleep(delay)


def fetch_missing(cache: Path, receipts: dict, pmcid: str, bibliography):
    path = cache / f"{pmcid}.xml"
    if path.exists() and pmcid in receipts:
        return
    # PMC permits at most three OAI requests per second. Cache hits do not wait.
    time.sleep(0.4)
    print(f"Fetching {pmcid} from PubMed Central", flush=True)
    request = Request(source_url(pmcid), headers={"User-Agent": "DinoWiki-local-research/1"})
    raw = download(request)
    inspect_xml(raw, pmcid, bibliography)
    checksum = digest(raw)
    if pmcid in receipts and receipts[pmcid]["sha256"] != checksum:
        raise CorpusError(f"{pmcid} has changed at the provider since the recorded receipt")
    if path.exists() and digest(path.read_bytes()) != checksum:
        raise CorpusError(f"{pmcid} cached article differs from the verified download")
    with atomic_output(path) as output:
        output.write(raw)
    receipts[pmcid] = {"pmcid": pmcid, "doi": PAPERS[pmcid][1], "sha256": checksum,
                        "byte_count": len(raw), "source_url": source_url(pmcid),
                        "accessed_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    with atomic_output(cache / "access.json") as output:
        output.write((json.dumps(list(receipts.values()), indent=2) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("fetch", "verify"))
    args = parser.parse_args()
    sources = load_sources(ROOT, catalog=True)
    CACHE.mkdir(exist_ok=True, parents=True)
    with (CACHE / ".papers.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX if args.action == "fetch" else fcntl.LOCK_SH)
        path = CACHE / "access.json"
        receipts = unique_by(json.loads(path.read_bytes()), "pmcid") if path.is_file() else {}
        for pmcid in PAPERS:
            if args.action == "fetch":
                fetch_missing(CACHE, receipts, pmcid, sources.references)
            if pmcid not in receipts:
                parser.exit(1, f"{pmcid} needs an access receipt. Run the fetch command.\n")
            _, article = verified_article(CACHE, pmcid, receipts[pmcid], sources.references)
            print(f"{pmcid} {article['reference_id']} {article['byte_count']} bytes {article['sha256']} {article['license_url']}")


if __name__ == "__main__":
    main()
