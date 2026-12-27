# Releasing

There is one long-lived branch, `main`.

- **Dev** (zug-dev.up.railway.app): Railway deploys every merge to `main`.
- **Production** (the `PRODUCTION_URL` repository secret): publishing a GitHub Release deploys
  its tag, using `.github/workflows/release.yml`.

## Release

1. Check that dev looks right and CI has passed on `main`.
2. Publish a release from `main`:

   ```sh
   gh release create v0.6.0 --target main --generate-notes
   ```

The workflow checks that the tag is on `main` and passed CI, deploys it, waits
for the site to serve it, then runs the smoke tests against production. A failed
smoke test doesn't roll back by itself. Pre-releases aren't deployed.

`/version.json` on the production site shows what is live.

## Roll back

Run the workflow with an older tag:

```sh
gh workflow run release.yml -f tag=vX.Y.Z
```

This doesn't undo database migrations, so each migration has to work with the
previous release's code too. To remove a column, stop using it in one release
and drop it in the next.

## Setup

One-time steps, in this order so production never has two ways to deploy:

1. In Railway's production environment, turn off automatic deploys for the `zug`
   service (disconnect its trigger branch).
2. In Railway's project settings, create a project token for the **production**
   environment. In GitHub, add it as the secret `RAILWAY_TOKEN` of the
   `production` environment (not as a repository secret).
3. In GitHub, set the repository secret `PRODUCTION_URL` to the production
   site, with `https://` and no trailing slash.
4. Merge `dev` into `main`, and make `main` the default branch on GitHub.
5. In Railway's dev environment, change the trigger branch to `main`.
6. Point open pull requests at `main`, delete `dev`, and remove it from
   `.github/workflows/node.js.yml`.
