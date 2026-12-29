# Changelog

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
