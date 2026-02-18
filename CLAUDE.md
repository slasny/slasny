# CLAUDE.md

This file provides guidance to AI assistants (Claude and others) working in this repository.

---

## Repository Overview

This repository is currently in its initial state with no source files committed yet. This file will be updated as the project structure and conventions are established.

**Repository:** `slasny/slasny`
**Remote:** Configured via local proxy

---

## Git Workflow

### Branching

- Feature branches must be created from the default branch (typically `main` or `master`)
- AI-generated branches follow the pattern: `claude/<task-slug>-<session-id>`
- Never push directly to `main` or `master`

### Commits

- Write clear, descriptive commit messages in the imperative mood (e.g., "Add user authentication" not "Added user authentication")
- Keep commits focused — one logical change per commit
- Reference issue numbers where applicable (e.g., `Fix login bug (#42)`)

### Push

- Always push with tracking: `git push -u origin <branch-name>`
- Only push to the branch designated for your task

---

## Development Guidelines

### General Conventions

- Prefer editing existing files over creating new ones
- Delete unused code rather than commenting it out or adding backwards-compatibility shims
- Do not add unnecessary abstractions, utilities, or helpers for one-time operations
- Do not add error handling for scenarios that cannot happen
- Validate only at system boundaries (user input, external APIs)

### Code Style

*(To be defined as the project grows — document language-specific style guides, linting rules, and formatting tools here)*

### Testing

*(To be defined — document how to run tests, testing framework, and coverage requirements here)*

### Dependencies

*(To be defined — document how to install dependencies and any version constraints here)*

---

## Project Structure

*(To be populated once source files are added)*

```
slasny/
├── CLAUDE.md          # This file
└── ...                # Source files to be added
```

---

## Commands

*(To be populated as scripts and tooling are established)*

| Command | Description |
|---------|-------------|
| *(none yet)* | |

---

## Security

- Never commit secrets, credentials, API keys, or `.env` files
- Do not introduce security vulnerabilities: SQL injection, XSS, command injection, etc.
- Follow OWASP Top 10 guidelines

---

## Updating This File

As the project grows, update this file to reflect:
- Project structure and purpose
- Language/framework in use
- How to install dependencies and run the project
- How to run tests and linters
- Key architectural decisions and conventions
- Any non-obvious gotchas or caveats
