# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Status

This repository is currently empty/initialized. As the project develops, this file should be updated with:
- Build, test, and lint commands
- Architecture patterns and conventions
- Development workflows
- Project-specific configuration

## Initial Setup Template

When code is added to this repository, populate this section with:

### Common Development Commands

```bash
# Installation
npm install  # or yarn, pip install, etc.

# Development
npm run dev  # or equivalent

# Build
npm run build  # or equivalent

# Testing
npm test  # or pytest, etc.
npm test -- --watch  # watch mode
npm test -- --testPathPattern=specific-test  # run single test

# Linting
npm run lint  # or eslint, pylint, etc.
```

### Architecture

Describe the high-level architecture here, including:
- Tech stack
- Directory structure and organization
- Key patterns (component structure, state management, etc.)
- Important configuration files
- Development environment setup

### Project Conventions

- Code style and formatting tools (Prettier, Black, etc.)
- Commit message format
- Branch naming conventions
- Code review process