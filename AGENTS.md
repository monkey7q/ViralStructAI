# AGENTS.md

## Project Context

Project: AttentionCut

Goal: build a competition-oriented AI full-stack MVP for short-video structure transfer, not an auto video production system.

Current mode:
- Single developer
- 3-week build window
- Step-by-step delivery
- Discussion first, execution second

Core product focus:
- reference video analysis
- structure template abstraction
- transfer generation
- multi-version comparison
- evaluation
- lightweight structure editing timeline

Non-goals for the early phase:
- full automatic video generation
- heavy video editing system
- over-engineered infrastructure

## Collaboration Rules

- Do not perform any mutating action unless the user has explicitly approved it.
- Mutating actions include: creating, editing, deleting files; installing dependencies; initializing scaffolds; running migrations; generating code; or changing project configuration.
- For every step, discuss and align first. Execution starts only after the user explicitly agrees.
- Do not jump ahead to future steps, even if the next change looks obvious or low risk.
- Do not expand scope without approval.
- If a change touches architecture, dependencies, file structure, prompts, data contracts, or task flow, confirm first.

## Working Method

Work strictly in the agreed step order.

For each step, align on:
- goal
- scope
- technical choice
- acceptance criteria
- fallback or downgrade plan

Prefer the smallest verifiable implementation.
Do not pre-build abstractions for future steps unless the current step requires them.
Optimize for delivery of the main product loop, not for framework completeness.
- Before any substantial exploration or execution, provide a short progress update describing what is being checked or changed.
- Do not perform opportunistic refactors or cleanup outside the currently approved step.

## Repository Responsibilities

Current repository shape is a light monorepo.

Directories:
- `apps/web`: the only business app in the early phase; hosts the Next.js app, web UI, API routes, and early server-side orchestration
- `packages/shared`: shared types, schemas, and constants only
- `prompts`: source-of-truth prompt definitions for AI capabilities
- `scripts`: local development and utility scripts
- `storage`: local runtime artifacts only; never treat this as source code

Rules:
- Do not add a second app in the early phase unless explicitly approved.
- Do not place heavy business logic in `packages/shared`.
- Do not commit runtime artifacts from `storage`.

## AI / Prompt / Output Constraints

- All production prompts for AI capabilities should live under `prompts/` unless there is a clear reason not to.
- Do not duplicate prompt text across business code.
- Application code may compose prompts, but the primary prompt source should remain traceable.
- Prompt changes should be deliberate and localized.
- Every AI-powered capability must be designed for traceability:
  - input is identifiable
  - prompt location is explicit
  - raw output can be retained when needed
  - parsed output is validated
  - failures are retryable
- UI should not directly depend on raw model output when a structured contract exists.

## Product Boundaries

Early priorities:
- structured workflow over polished content output
- web first, h5 later
- single-version flow before multi-version flow
- main loop before advanced editing

Boundary constraints:
- timeline is a structure editor, not a full video editor
- h5 is a lightweight entry, not a full duplicate of web
- avoid building features that are not directly supporting the agreed product loop
