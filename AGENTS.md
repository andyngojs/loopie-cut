# Repository instructions

## Git commits

Do not create, amend, or otherwise modify a Git commit unless the user explicitly asks for a commit operation.

## Git Commit Rules

- Use clear, concise, descriptive commit messages.
- Include a descriptive commit body when the changes are non-trivial
- Use the imperative mood: add:, fix:, update:, remove:, refactor:, agent:, feat:, chore:,docs:.
- Do not use vague messages such as update, fix stuff, changes, or WIP.
- Do not add Co-authored-by or similar AI attribution unless explicitly requested.
- Do not mention AI, Codex, Claude, ChatGPT, Cursor or automated generation in commit messages.

## Commit Format

- Follow the Conventional Commits specification: https://www.conventionalcommits.org/en/v1.0.0/
- Structure: `<type>[optional scope]: <description>`, followed by an optional body and optional footer(s).
- Use `!` after the type/scope (e.g. `feat!:`) or a `BREAKING CHANGE:` footer to flag a breaking change.
