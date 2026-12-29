# Changelog

## v0.2.0 · December 29, 2026

### Application

- Build campaign drafts from a 30-day target in the new campaign planner.
- Sort and reorder table columns, edit cells in bulk and manage saved views.
- Copy and move workflow branches, review LinkedIn connection steps and handle provider cooldowns.
- Use installation settings for asset storage, sender addresses and optional publishing integrations.

### Database and upgrade

The new migration adds Tables, campaign plans, workflows and supporting access policies. It applies after the November baseline and resolves the missing `list_columns` limitation in v0.1.0. It contains no customer records.

**Before upgrading**, back up your database and review [the upgrade instructions](docs/SELF_HOSTING.md#upgrading-from-v010). Workflow webhook callers now need a gateway JWT. Review retired pool functions, asset storage, Vault settings and scheduled jobs before enabling automation.

## v0.1.0 · December 29, 2026

First tagged release of self-hosted ACA.

### Calendar

- Open images, carousels and videos in a larger preview. Use the arrow keys to browse images and Escape to close the preview.
- See media in its original proportions and bring the first comment into view when editing a post.
- Return to the calendar with the browser Back button. LinkedIn company pages can refresh expired avatars.

### Community

The [roadmap](ROADMAP.md) lists priorities and ways to help. The [contribution guide](CONTRIBUTING.md) explains how to submit a change.

### Upgrading from the December 26 snapshot

Rebuild and redeploy the web app and deploy the updated `scheduler-destinations` function. This update adds no database migrations. See the [self-hosting guide](docs/SELF_HOSTING.md) for setup.

**Known limitation.** The current database baseline lacks the `list_columns` table used by Tables. On a fresh install, column operations may fail. Calendar preview changes do not require this table.
