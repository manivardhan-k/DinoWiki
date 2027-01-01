import { AtlasPageContent } from "../components/atlas/AtlasPageContent";
import { DinosaurDirectory } from "../components/atlas/DinosaurDirectory";
import { TopBar } from "../components/atlas/TopBar";
import { getDinoFacts } from "../lib/content/dino-facts";
import { listTaxa } from "../lib/content/repository";

export default function HomePage() {
  const taxa = listTaxa();
  const featured = ["triceratops-horridus", "tyrannosaurus-rex", "stegosaurus-stenops", "brachiosaurus-altithorax", "velociraptor-mongoliensis", "allosaurus-fragilis"];
  const rank = (slug: string) => featured.includes(slug) ? featured.indexOf(slug) : featured.length;
  const records = taxa.map(taxon => {
    const facts = getDinoFacts(taxon.slug);
    return {
      ...taxon,
      period: facts?.period,
      diet: facts?.diet,
      region: [...new Set(facts?.places.map(p => p.continent))].join(", "),
    };
  }).sort((a,b) => Number(b.hasModel) - Number(a.hasModel) || rank(a.slug) - rank(b.slug) || a.scientificName.localeCompare(b.scientificName));
  return <>
    <TopBar current="dinosaurs" taxa={taxa} />
    <AtlasPageContent className="atlas-container">
      <DinosaurDirectory taxa={records} />
    </AtlasPageContent>
  </>;
}
