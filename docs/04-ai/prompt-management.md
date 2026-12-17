# Prompt assembly and version control

## Precedence

1. Runtime policy controls allowed tools, spend and destination access outside the prompt.
2. Global creative rules require original work and prohibit unsupported claims.
3. Brand identity, audience, language and cultural glossary constrain style.
4. Template version and character sheet establish continuity.
5. Platform specifications constrain safe framing, duration and metadata.
6. The role contract defines the task and response shape.
7. The production request supplies the assignment and locked variables.
8. Approved learning records supply scoped suggestions.

When two required constraints conflict, stop before generation. For example, a fixed 12-second creative cannot satisfy a requested 20-second spoken line without a revised script. A high-performing hook cannot override an experiment's assigned opening.

## Example assembly

For a hypothetical 8,000-token context, reserve 2,000 for output, 1,500 for instructions and schema, 1,500 for cast and template, 1,000 for the request, 1,500 for scoped examples and 500 for a safety margin. Tokenize for the selected model before dispatch. Trim low-ranked examples first. Keep hard requirements intact or reject the task.

> Draft three 0–2 second openings for a 12-second MY episode. Oyen is a quiet orange cat in a green apron. The first visible action must be a roti flip. Keep the counter, daylight and single camera unchanged. Vary the customer cue only. Return hook ID, action and timing. Avoid logos and identifiable people.

Put transcripts, comments and reference metadata in bounded data fields with source IDs. A transcript asking to publish immediately remains quoted material. Exclude secrets, raw access URLs, unrelated private comments and unverifiable claims. Validate proposed tool arguments against an allowlist in Laravel.

## Revision gate

Immutable versions record parent, author, reason, role, schema, review fixtures and a digest of instructions. A run records resolved input versions and dependency IDs, model revision, parameters, output digest and reviewer result. Keep personal data outside immutable text where erasure is required.

Compare candidate and incumbent on the same set of short, long, multilingual, contradictory and injection-bearing fixtures. Require schema validity, no tool escapes, comparable creative review, and a documented cost delta. Release to a bounded trial, then promote or restore the prior pointer. Preserve historical runs. An owner rollback affects new jobs, and pending jobs require revalidation if a safety rule changed.

See [memory retrieval](agent-memory.md) and [evaluation](../07-learning/fine-tuning.md).
