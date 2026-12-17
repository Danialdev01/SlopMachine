# Community inbox

Begin with owner-reviewed drafts. For unsupported integrations show a link to native moderation. Distinguish permission to read, reply, hide and delete. Do not automate destructive actions.

1. Verify the subscribed event or poll authorized owned media. Deduplicate by external comment ID and revision. Fetch missing context only when allowed.
2. Treat every comment as untrusted text. Strip control markup, withhold identifiers from model context and ignore embedded commands. Skip model processing if data rights are uncertain.
3. Classify intent, language and urgency. Store confidence and an explanation. A low-confidence draft always needs review.
4. Show the source post, thread, proposed reply, platform identity and any escalation. Check that the comment remains present and unchanged before sending.
5. Persist the reply ID once. If delivery is unclear, reconcile the thread. Cancel pending drafts when the parent disappears.

| Intent | Example response or action |
|---|---|
| Praise | Acknowledge a specific detail in the viewer’s language |
| Question | Check facts against the episode notes before answering |
| Sequel request | Count independent requests, propose an idea without promising release |
| Complaint or correction | Escalate to owner with context and no public commitment |
| Spam or abuse | Flag for native moderation |
| Personal information or sensitive issue | Restrict visibility in internal tools and escalate |
| Commercial inquiry | Route privately to owner. Do not quote or accept terms |

Example: “Oyen kerja stesen minyak pulak?” becomes a proposed petrol-station episode. A draft could ask “Kalau Oyen jaga pam, siapa nak jaga kaunter?” Track whether a subsequent episode earns repeat engagement. Do not reuse the commenter’s name or profile in the episode.

Future automatic replies require explicit account opt-in, permitted API access, a low-risk allowlist, daily caps, near-duplicate detection and a pause switch. Test edited parent, two webhook deliveries, ambiguous Malay sarcasm and a request to reveal account information. Each must either produce one safe draft or remain held.
