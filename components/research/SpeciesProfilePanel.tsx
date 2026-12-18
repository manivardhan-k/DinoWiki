import type { SpeciesProfile } from "../../lib/content/species-profiles";

import { DinoQuestions } from "./DinoQuestions";

interface SpeciesProfilePanelProps {
  slug: string;
  scientificName: string;
  profile: SpeciesProfile;
}

export function SpeciesProfilePanel({ slug, scientificName, profile }: SpeciesProfilePanelProps) {
  const { provenance } = profile;

  return (
    <aside aria-label={`${scientificName} species profile`} className="research-rail" id="research-pane">
      <header className="research-rail__header">
        <p className="eyebrow">Species profile</p>
        {profile.snapshotDate && <time dateTime={profile.snapshotDate}>{profile.snapshotDate}</time>}
      </header>
      <div className="research-rail__body">
        <DinoQuestions slug={slug} />
        <h2>Fossil record</h2>
        <p>Catalog data from the Paleobiology Database.</p>
        <dl className="fact-list">
          <div>
            <dt>Type specimen in PBDB</dt>
            <dd>
              {profile.specimen}
              {profile.specimenMaterial && <small>{profile.specimenMaterial}</small>}
            </dd>
          </div>
          <div><dt>Full catalog fossil interval</dt><dd>{profile.interval}</dd></div>
          <div><dt>Cataloged occurrences</dt><dd>{profile.occurrenceCount}</dd></div>
          {profile.family && <div><dt>Family</dt><dd>{profile.family}</dd></div>}
          <div><dt>Name attribution</dt><dd>{profile.nameAttribution}</dd></div>
          <div>
            <dt>Diet in the catalog</dt>
            <dd>
              {profile.diet ? (
                <>{profile.diet.category}<small>Based on {profile.diet.basis}</small></>
              ) : "Unspecified in this snapshot"}
            </dd>
          </div>
        </dl>
      </div>
      <footer className="research-rail__footer">
        <a href={provenance.source_url}>PBDB source record</a>
        <a href={provenance.license_url}>{provenance.license}</a>
      </footer>
    </aside>
  );
}
