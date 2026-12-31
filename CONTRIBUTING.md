# Contributing to Synveda

Bug reports, questions, documentation fixes, tests and code are all welcome. You do
not need an AI assistant, a cloud account or paid model access.

## Your first change

1. Pick something small from the [open issues](https://github.com/synveda/synveda/issues)
   or the [code map](docs/DEVELOPMENT.md#code-map). For a typo, a test or a
   focused fix, open a pull request directly. For a larger design or an API change,
   open an issue first.
2. Fork the repository and create a branch:

   ```sh
   git clone https://github.com/YOUR-USERNAME/synveda.git
   cd synveda
   git switch -c fix/describe-your-change
   make check-fast
   ```

   `make check-fast` needs only Git, Make and Node. The
   [developer guide](docs/DEVELOPMENT.md#source-setup) covers the other tools.
3. Make one focused change and run the checks for that area.
4. Open a pull request against `main`. Say what was wrong, what happens now, and what
   you ran. If you could not run a check, say which and why. Add a screenshot for
   console changes, using fictional data.

Start the commit and PR subject with a feature ID from the
[feature inventory](docs/backlog/STATUS.md), as in `FEATURE-ID: end silent runs from the
console`. If you are not sure which one fits, ask in the PR. Use IDs only there; in
code and documentation, name the feature in words.

## Rules for code

- Every read and write goes through Cedar policy. PostgreSQL row-level security is a
  second check that keeps tenants apart. No setting or test may bypass either. The
  [product principles](docs/SYNVEDA_SEED.md#2-product-principles-non-negotiable) explain
  this.
- Rust code must pass rustfmt and Clippy with no warnings. Avoid `unwrap` and panics in
  production code, put limits on input and work, and do not leak secrets in errors.
- Product SQL is static, checked by SQLx and kept in `synveda-store`.
- Test the behaviour you change, including the cases that should be refused. Database
  tests are skipped when there is no database, so run the
  [database checks](docs/DEVELOPMENT.md#validation) for storage or access changes.
- Do not edit generated files by hand. [Regenerate them](docs/DEVELOPMENT.md#generated-contracts).
- Do not add compatibility code for older pre-1.0 versions.

A new feature needs an entry in the inventory and a short brief while it is open. A new
architectural choice needs a [decision record](docs/adr/adr-0000-template.md). A small
fix needs neither.

## Writing documentation

Write for someone using Synveda for the first time. Use short sentences and everyday
words, say what to do before why, and keep each command in one place and link to it.
Say plainly what does not work yet. Test evidence and history belong in the working
records, not in the guides.

## Review

Maintainers decide what is merged. Support is best effort, with no promised response
time. You are responsible for understanding everything you submit, whatever tools you
used to write it; please do not send bulk generated code or text you have not reviewed.
Be respectful, and do not share other people's private information.

Contributions are licensed under [Apache-2.0](LICENSE). Check the licence before you
copy code or assets, and keep existing [notices](NOTICE).

## Security

Report suspected vulnerabilities [privately](SECURITY.md), never in a public issue.
