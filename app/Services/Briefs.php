<?php

namespace App\Services;

use App\Services\Creative\Craft;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner-assisted briefs. The owner writes or pastes a brief produced in a
 * supported client such as Codex or Claude. Imported and generated briefs
 * share the same validator.
 */
final class Briefs
{
    public const TOOLS = ['codex', 'claude', 'handwritten', 'other'];

    /** Same owner-reviewed format for the local CLI and copy/paste workflow. */
    public static function subscriptionPrompt(): string
    {
        $idea = Roles::FIXTURES['oyen-roti-canai']['idea'];
        $rules = Craft::guidance();

        return <<<PROMPT
        Create one original short video brief. $idea
        Return only a JSON object, no Markdown or other text. Do not use tools.
        $rules
        Replace the uppercase placeholders with concise original text, three distinct hooks (under 200 characters each), and actions (under 300 characters). Keep all keys, IDs and timing unchanged.
        {"schema":"brief.v1","source_ids":["fixture:oyen-roti-canai"],"payload":{"premise":{"options":[{"id":"p1","premise":"PREMISE","conflict":"CONFLICT","payoff":"PAYOFF"}],"selected":"p1"},"hooks":[{"id":"h1","text":"FIRST HOOK","duration_ms":1500},{"id":"h2","text":"SECOND HOOK","duration_ms":1500},{"id":"h3","text":"THIRD HOOK","duration_ms":1500}],"ending":"ENDING","duration_ms":12000,"shots":[{"id":"s1","start_ms":0,"end_ms":3000,"action":"OPENING"},{"id":"s2","start_ms":3000,"end_ms":8000,"action":"ESCALATION"},{"id":"s3","start_ms":8000,"end_ms":12000,"action":"REVEAL"}]}}
        PROMPT;
    }

    /** The single validator for every brief.v1 envelope. */
    public static function validate(array|string $document, array $identity, array $sources, int $durationMs): array
    {
        return Contracts::brief($document, $identity, $sources, $durationMs);
    }

    /** Sources the owner may cite: owned fixtures and the active brand's own drafts. */
    public static function sources(object $brand): array
    {
        return [...array_column(Roles::FIXTURES, 'source_id'),
            ...Studio::drafts($brand)->orderBy('id')->pluck('id')->map(fn ($id) => "draft:$id")->all()];
    }

    /** Validate and record an imported brief, accepted or rejected, with provenance. Call inside a transaction. */
    public static function import(object $brand, string $document, string $tool, int $userId, string $trace): object
    {
        $fixture = Roles::FIXTURES['oyen-roti-canai'];
        $identity = ['workspace' => $brand->workspace_id, 'project' => null, 'run' => null, 'step' => null, 'attempt' => null,
            'role' => 'owner_import', 'versions' => null, 'usage' => null];
        [$envelope, $error] = self::validate($document, $identity, self::sources($brand), $fixture['duration_ms']);
        $row = DB::table('brands')->where('id', $brand->id)->sole();
        $provenance = ['origin' => 'manual', 'tool' => $tool, 'simulated' => false, 'unattended' => false,
            'brand' => ['id' => $row->id, 'revision' => $row->revision], 'template' => ['key' => $fixture['template'], 'version' => Roles::TEMPLATE_VERSION],
            'source_ids' => $envelope['source_ids'] ?? [], 'input_digest' => hash('sha256', $document), 'trace_id' => $trace];
        $stored = $envelope ?? ['schema' => 'brief.v1', ...$identity, 'status' => 'failed', 'payload' => null, 'error' => $error];
        $id = (string) Str::uuid();
        DB::table('briefs')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'run_id' => null,
            'origin' => 'manual', 'state' => $envelope ? 'accepted' : 'rejected',
            'digest' => hash('sha256', json_encode($stored)), 'envelope' => json_encode($stored), 'provenance' => json_encode($provenance),
            'error' => $error ? json_encode($error) : null, 'user_id' => $userId, 'trace_id' => $trace]);

        return DB::table('briefs')->where('id', $id)->sole();
    }

    public static function recent(object $brand): array
    {
        return DB::table('briefs')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->orderByDesc('created_at')->orderByDesc('id')->limit(5)->get(['id', 'run_id', 'origin', 'state', 'error', 'created_at'])
            ->map(fn ($b) => [...(array) $b, 'error' => $b->error ? json_decode($b->error, true) : null])->all();
    }
}
