# The form of a folder guide

A folder guide is the `index.md` of a folder of a handbook. For example:

```markdown
# Product

This folder holds what the project is for, who uses it, what each feature does, and the product decisions with their reasons.

Files:

- overview.md: what the project is and its direction.

Where new information goes:

- A feature: a paragraph in features.md. A feature with many facts gets its own file, and one line in this guide.
- A product decision: decisions.md, with its reason.
```

## A template

A folder can hold a `_template.md`. Then the Write step of the `steps` and `shortlist` modes follows it for a new file of that folder, and never changes it.

## Limits

Two limits of the Write step of `steps` and `shortlist`: it never makes or writes a new `index.md`, so a folder that it makes has no guide until a person or an agent writes one. It does update the list of an existing guide.
