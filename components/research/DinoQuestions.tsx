import { getDinoFacts, whenItLived } from "../../lib/content/dino-facts";
import { FactSourceLinks } from "./FactSourceLinks";
import styles from "./DinoQuestions.module.css";

export function DinoQuestions({ slug }: { slug: string }) {
  const facts = getDinoFacts(slug);
  if (!facts) return null;
  return (
    <section aria-labelledby="dinosaur-questions" className={styles.questions} id="questions">
      <h2 id="dinosaur-questions">Questions</h2>
      <details>
        <summary>Where have its fossils been found?</summary>
        <ul>
          {facts.places.map(site => (
            <li key={site.sourceUrl}>{site.place}, {site.country}. <a href={site.sourceUrl}>Fossil record</a></li>
          ))}
        </ul>
      </details>
      <details>
        <summary>When did it live?</summary>
        <p>{whenItLived(facts)} <FactSourceLinks sources={facts.ageSources} /></p>
      </details>
      <details>
        <summary>What did it eat?</summary>
        <p>{facts.dietAnswer} <FactSourceLinks sources={facts.dietSources} /></p>
      </details>
      <details>
        <summary>What kind of dinosaur was it?</summary>
        <p>{facts.name} was {/^[aeiou]/.test(facts.kind) ? "an" : "a"} {facts.kind}. <FactSourceLinks sources={facts.groupSources} /></p>
      </details>
    </section>
  );
}
