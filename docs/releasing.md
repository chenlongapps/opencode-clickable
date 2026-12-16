# Release guide

[README](../README.md) · [Verification](verification.md)

### Configure publishing

Configure [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) for the unscoped package `opencode-clickable`, GitHub owner `chenlongapps`, repository `opencode-clickable` and workflow filename `release.yml`. The publish job uses GitHub OIDC with `id-token: write` and `contents: read`. The workflow declares no GitHub environment. Verify the npm-side trust relationship separately.

### Prepare a release

1. Check `npm view opencode-clickable versions dist-tags --json` against the public registry. The staging placeholder `0.0.0-stage` contains no plugin. Choose an unused stable `X.Y.Z` above latest.
2. During release preparation, keep the manifest and lockfile versions aligned. Review both READMEs and FAQs for installation guidance. Keep [the package allowlist](../scripts/check-package.mjs) in sync with runtime files. The archive includes both READMEs and the license. Documentation and demo assets are served from GitHub.
3. Run the [development checks](../README.md#development) and review the changes on main. Pull requests and pushes to main run [CI](../.github/workflows/ci.yml). They do not publish.

### Publish the verified archive

From [Release](https://github.com/chenlongapps/opencode-clickable/actions/workflows/release.yml), manually select **main** and enter the exact stable version already in `package.json`. The [workflow](../.github/workflows/release.yml) serializes releases under `npm-release` and reruns CI. It does not bump versions.

The publish job downloads the tested artifact, checks the input against CI's version, verifies SHA-256 and reads the packed manifest to confirm name and version. It rejects existing versions and versions at or below latest, and stops on registry errors other than a missing package. It publishes that same archive with public access, scripts disabled and provenance enabled. There is no second build or pack.

### Confirm delivery

Check the registry version, latest tag, provenance and exported `./tui` entry. Test the global command in a clean profile with a supported host before promoting it as the default installation. Check both README languages, badge data, SVG fallback and links on GitHub and npm. If a run fails, check whether the version is already public before retrying.
