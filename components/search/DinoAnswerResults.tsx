import Link from "next/link";
import type { DinoFacts, FossilPlace } from "../../lib/content/dino-facts";
import type { CatalogAnswer, DinoMatch } from "../../lib/search/dino-answers";
import { FactSourceLinks } from "../research/FactSourceLinks";
import styles from "./DinoSearch.module.css";

function periodLabel(item: DinoFacts) {
  if (item.disputedEpoch) return `${item.period} (sources differ on the age)`;
  if (!item.age) return item.period;
  const scope = item.age.sites ? "fossil sites dated to " : "";
  return `${item.period} (${scope}${item.age.label})`;
}

export function DinosaurTraits({ item, includeDiet = false }: { item: DinoMatch; includeDiet?: boolean }) {
  const feeding = item.feedingEvidence;
  return <>
    <p className={styles.traits}>
      {periodLabel(item)} · {item.kind}
      {!includeDiet && (feeding ? <> · <a href={feeding.href}>{feeding.label}</a></> : item.diet && <> · {item.diet}</>)}
    </p>
    {includeDiet && <p className={styles.traits}>{item.dietAnswer} <FactSourceLinks sources={item.dietSources} /></p>}
  </>;
}

export function FossilSites({ places }: { places: FossilPlace[] }) {
  return (
    <ul aria-label="Fossil sites" className={styles.places}>
      {places.map(site => (
        <li key={site.sourceUrl}>
          {site.place}, {site.country} <a href={site.sourceUrl} aria-label={`Fossil record for ${site.place}`}>Fossil record</a>
        </li>
      ))}
    </ul>
  );
}

function DinosaurCards({ items, onNavigate, includeDiet }: {
  items: DinoMatch[];
  onNavigate: () => void;
  includeDiet?: boolean;
}) {
  return <ul className={styles.cards}>
    {items.map(item => (
      <li key={item.slug}>
        <Link className={styles.name} href={"/taxa/" + item.slug} onClick={onNavigate}>{item.name}</Link>
        <DinosaurTraits item={item} includeDiet={includeDiet} />
        <FossilSites places={item.places} />
      </li>
    ))}
  </ul>;
}

export function DinoAnswerResults({ answer, onNavigate, embedded = false }: {
  answer: CatalogAnswer;
  onNavigate: () => void;
  embedded?: boolean;
}) {
  const Wrapper = embedded ? "div" : "section";
  return (
    <Wrapper aria-label={embedded ? undefined : "Dinosaur answers"} className={embedded ? styles.readerMatch : styles.answer}>
      <h3 aria-live="polite">{answer.heading}</h3>
      <p>{answer.summary}</p>
      {answer.sources?.length ? <div className={styles.sources}><FactSourceLinks sources={answer.sources} /></div> : null}
      {answer.groupBy === "continent" ? <>
        <p>{answer.items.length} dinosaurs with fossil sites in this atlas</p>
        {["North America", "South America"].map(continent => {
          const items = answer.items.map(item => ({
            ...item, places: item.places.filter(site => site.continent === continent),
          })).filter(item => item.places.length);
          return items.length ? <section key={continent} aria-label={continent}>
            <h4>{continent}</h4>
            <DinosaurCards items={items} onNavigate={onNavigate} includeDiet={answer.includeDiet} />
          </section> : null;
        })}
      </> : answer.items.length > 0 && <DinosaurCards items={answer.items} onNavigate={onNavigate} includeDiet={answer.includeDiet} />}
    </Wrapper>
  );
}
