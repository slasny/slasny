# CLAUDE.md

This file provides guidance to AI assistants (Claude and others) working in this repository.

---

## Repository Overview

AR shooter for phones: solo against drones, later 1v1 in one room. So far it holds a web demo in `demo/` (plain ES modules, three.js from a CDN, no build step).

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

```
slasny/
├── CLAUDE.md          # This file
└── demo/
    ├── index.html     # Markup
    ├── style.css
    ├── main.js        # Game loop, aiming, camera, UI
    ├── models.js      # Procedural three.js models
    ├── sound.js       # WebAudio effects
    ├── duel.js        # Hit test on a real person (MediaPipe Pose)
    ├── fetch-vendor.sh
    └── vendor/        # MediaPipe files, git-ignored
```

---

## Commands

| Command | Description |
|---------|-------------|
| `demo/fetch-vendor.sh` | Download MediaPipe and the pose model (needed for the hit test) |
| `python3 -m http.server -d demo` | Serve the demo; a phone needs HTTPS for the camera and gyroscope |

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
