# Local export checks

Follow the [root setup](../README.md#verification-commands) and [reader setup](../services/ml/README.md#prepare-and-test-the-reader). The model directory and model filter use the current manifests. The export has 50 active profiles, 47 with models and four archived profiles.

Run `npm run start -- --hostname 127.0.0.1 --port 4173` after the production build. With the app still running, `npm run test:e2e` uses that server. The visual worksheet test uses synthetic data. Review [asset provenance](asset-provenance.md) before adding any media.
