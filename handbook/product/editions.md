# gcontext: the two editions

Status: approved by the maintainer on 2026-12-04.

gcontext comes in two editions. Both share one loop: see the health of the context, see what fails, fix it, and see later that the fix worked. The second edition adds a place where the context lives and a pass that keeps it in order.

## 1. Basic gcontext

Basic gcontext plugs into the setup the user already has: their own CLAUDE.md, AGENTS.md, docs, skills and hooks. It changes nothing in that setup on its own.

It has two parts:

- **Health** (the old context-health). It reads the user's context files and the past sessions of the project, and gives a health score. It shows what fails, with the evidence from the sessions: a rule that agents broke, a link that points to the wrong place, a file that agents searched for or never found. It also shows what works, so the user knows not to touch it. For each problem it proposes a fix that the user can apply in a few clicks, and in later sessions it checks whether the problem came back.
- **Show context** (the old show-context). It shows what fills the context window of one session, and where each answer came from.

The user improves the score with benchmark questions: questions that a good context must let an agent answer, each with the file where the answer is. Questions can be written by hand or generated from past sessions.

## 2. Handbook gcontext

Handbook gcontext has everything in basic gcontext. In addition, the context is saved in a handbook: a folder of the repo that follows the handbook rules (see [vision.md](vision.md)). Sessions add what they learn to the handbook through the gateway.

It also adds **dreaming**: a pass that runs in the background, reviews past sessions, and reorganizes the handbook. The word comes from Anthropic.

## What the two editions share

- One loop: health at a glance, what fails, the fix, and whether the fix worked.
- A small health hint for any status line, with a link to "view and fix context".
- A score is always shown. A small sample of sessions never hides it: the hint and the view say how many sessions the score comes from.
- The score measures performance: how well agents find and use the context. Rules that agents obey or break appear as items to fix or as working items, not as a separate count. How the score is computed will be redone after real use.
- The check after each session is on by default. The view says how many tokens the checks used. It never shows a price by default.
- The user never types or learns a command name. They use gcontext from the IDE (the status line and `/gcontext`) and from the view.

## What the user needs for each edition

| | Basic | Handbook |
| --- | --- | --- |
| Their own context files | yes | they can stay, the handbook holds the new context |
| Past Claude Code sessions | yes | yes |
| Health, show context, benchmarks | yes | yes |
| Handbook and gateway | no | yes |
| Dreaming | no | yes |
