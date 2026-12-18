import { ArrowDown, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AtlasPageContent } from "../components/atlas/AtlasPageContent";
import { DinosaurDirectory } from "../components/atlas/DinosaurDirectory";
import { TopBar } from "../components/atlas/TopBar";
import { getDinoFacts } from "../lib/content/dino-facts";
import { listTaxa } from "../lib/content/repository";
import styles from "./home.module.css";

export default function HomePage() {
  const taxa = listTaxa().sort((a, b) => a.scientificName.localeCompare(b.scientificName));

  return (
    <>
      <TopBar current="dinosaurs" taxa={taxa} />
      <AtlasPageContent className="atlas-container">
        <section className={styles.hero} aria-labelledby="home-heading">
          <div className={styles.intro}>
            <h1 id="home-heading">Explore the <em>dinosaur atlas</em></h1>
            <p>Find fossil records, compare 3D models, and ask questions about dinosaurs.</p>
            <a className={`atlas-button atlas-button--primary ${styles.browse}`} href="#dinosaur-index">
              Browse dinosaurs <ArrowDown aria-hidden="true" size={16} />
            </a>
          </div>
          <figure className={styles.feature}>
            <Link aria-labelledby="featured-specimen" className={styles.plate} href="/taxa/triceratops-horridus">
              <svg aria-hidden="true" className={styles.specimenBackdrop} viewBox="0 0 600 380">
                <circle cx="394" cy="140" r="88" fill="#d79b4b" />
                <path fill="#c2976d" d="M0 214 96 125l36 12 62 44 54-19 112 67 129-62 111-23v236H0Z" />
                <path fill="#956c4d" d="M0 208l101-31 46 34 70 5 78 45 122-40 65-42 118 5v196H0Z" />
                <path fill="#46584b" d="M0 301q180-95 331-22t269-42v143H0Z" />
                <path fill="#293b34" d="M0 274q106 22 191 61t231-27l178-33v105H0Z" />
              </svg>
              <span className={styles.plateLabel}>
                <em id="featured-specimen">Triceratops horridus</em>
                <span className={styles.platePeriod}>{getDinoFacts("triceratops-horridus")?.period}</span>
                <ArrowUpRight aria-hidden="true" size={18} />
              </span>
            </Link>
          </figure>
        </section>
        <DinosaurDirectory taxa={taxa.map((taxon) => ({ ...taxon, period: getDinoFacts(taxon.slug)?.period }))} />
      </AtlasPageContent>
    </>
  );
}
