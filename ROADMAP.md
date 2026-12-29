# ACA self-hosted roadmap

Start with a [good first issue](https://github.com/Automated-Client-Acquisition/aca/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Comment on the issue before you start and link it in your pull request.

## Where contributors can help now

- **Imports** — Test how ACA maps duplicate and differently spelled CSV headers so a second column cannot overwrite a contact field.
- **Scheduling** — Check local dates around midnight and New Year. Make image selection easier with touch and assistive technology.
- **Self-hosting** — Help operators check worker health and verify calendar previews without publishing a post.

## Next steps for maintainers

1. **Bring the database baseline up to date.** Verify a fresh install and an upgrade from the previous baseline. Check that Tables can create columns, sort rows and save views before enabling new bulk edits.
2. **Verify campaign planning on a fresh workspace.** Test plan creation and retrieval across two separate organizations with fictional contacts and sending disabled.
3. **Review workflow and LinkedIn updates.** Check branch routing, stop-on-reply behavior and duplicate delivery prevention with simulated providers before making these changes available to self-hosters.

These priorities can change. See the [changelog](CHANGELOG.md) for shipped work or [start a discussion](https://github.com/Automated-Client-Acquisition/aca/discussions) to propose a different priority.
