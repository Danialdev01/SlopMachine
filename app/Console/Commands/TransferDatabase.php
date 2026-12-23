<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;

/**
 * Copies every application table between two configured connections and
 * compares row counts, primary keys and content. Pause writes first.
 */
final class TransferDatabase extends Command
{
    protected $signature = 'studio:transfer
        {source : Source connection name from config/database.php}
        {target : Migrated, empty target connection name}
        {--compare : Compare only. Write nothing}';

    protected $description = 'Copy every application table to an empty database, reset sequences and compare IDs, counts and content';

    /** Dependency order. A table missing from this list stops the transfer. */
    public const TABLES = [
        'users', 'password_reset_tokens', 'sessions', 'jobs', 'job_batches', 'failed_jobs',
        'roles', 'workspaces', 'workspace_members', 'brands', 'drafts', 'draft_claims', 'studio_events',
        'workflow_probes', 'probe_attempts', 'workflows', 'workflow_versions', 'workflow_runs',
        'workflow_steps', 'workflow_step_attempts', 'workflow_dispatches',
        'ai_providers', 'ai_models', 'provider_price_versions', 'provider_connections', 'prompt_templates',
        'prompt_versions', 'agents', 'agent_versions', 'workspace_controls', 'budgets', 'budget_revisions',
        'spend_authorizations', 'provider_calls', 'budget_reservations', 'cost_entries', 'agent_runs', 'briefs', 'content_ideas', 'content_projects', 'storyboards', 'scenes', 'script_versions', 'media_assets', 'render_jobs', 'fixture_cuts', 'research_sources', 'reference_analyses', 'analysis_evidence', 'reference_templates',
        'oauth_states', 'social_accounts', 'account_connections', 'publications', 'publication_attempts',
        'metric_definitions', 'metric_reports', 'metric_observations', 'metric_checkpoints',
        'experiments', 'experiment_assignments', 'strategy_versions', 'recommendations',
        'studio_connections', 'planner_probes', 'template_families', 'template_specs', 'template_operations', 'plan_assets', 'plan_render_attempts', 'production_quotes', 'source_permissions', 'clone_requests', 'clone_attempts',
        'topic_sources', 'topic_candidates', 'template_schedules', 'schedule_targets', 'schedule_occurrences', 'occurrence_deliveries',
        'refinement_sessions', 'refinement_turns', 'template_reviews', 'template_sample_feedback', 'template_narration_assets', 'topic_runs',
        'episodes', 'delivery_callbacks', 'delivery_readiness', 'delivery_reports', 'template_recommendations', 'template_experiment_assignments',
        'service_usage', 'voice_takes', 'films', 'film_jobs', 'film_timings',
    ];

    /** Disposable. Rebuilt after cutover. Locks must never carry over. */
    public const SKIPPED = ['cache', 'cache_locks', 'migrations', 'modal_budget_lock'];

    /** Rows the target's migrations seed. Replaced with the source's rows and IDs. */
    private const SEEDED = ['roles', 'metric_definitions'];

    public function handle(): int
    {
        $names = [$this->argument('source'), $this->argument('target')];
        foreach ($names as $name) {
            if (! is_array(config("database.connections.$name"))) {
                $this->error("Unknown connection $name.");

                return self::FAILURE;
            }
        }
        [$from, $to] = array_map(fn ($name) => DB::connection($name), $names);
        if ($names[0] === $names[1] || $this->identity($from) === $this->identity($to)) {
            $this->error('Source and target are the same database.');

            return self::FAILURE;
        }
        foreach ([$from, $to] as $db) {
            $tables = array_column($db->getSchemaBuilder()->getTables(), 'name');
            $unknown = array_diff($tables, self::TABLES, self::SKIPPED);
            $missing = array_diff(self::TABLES, $tables);
            if ($unknown || $missing) {
                $this->error($db->getName().' schema differs. Unlisted: '.implode(', ', $unknown).'. Missing: '.implode(', ', $missing).'.');

                return self::FAILURE;
            }
        }
        if ($from->table('migrations')->orderBy('migration')->pluck('migration') != $to->table('migrations')->orderBy('migration')->pluck('migration')) {
            $this->error('Migration history differs. Migrate the target to the same version first.');

            return self::FAILURE;
        }
        if (! $this->option('compare')) {
            $occupied = array_filter(array_diff(self::TABLES, self::SEEDED), fn ($t) => $to->table($t)->exists());
            if ($occupied) {
                $this->error('Target is not empty: '.implode(', ', $occupied).'. Refusing to overwrite.');

                return self::FAILURE;
            }
            $to->transaction(fn () => $this->copy($from, $to));
        }

        return $this->compare($from, $to) ? self::SUCCESS : self::FAILURE;
    }

    private function identity(Connection $db): string
    {
        $config = $db->getConfig();

        return implode('|', [$db->getDriverName(), $config['host'] ?? '', $config['port'] ?? '',
            $db->getDriverName() === 'sqlite' ? realpath($config['database']) ?: $config['database'] : $config['database']]);
    }

    /** @return list<string> */
    private function keys(Connection $db, string $table): array
    {
        foreach ($db->getSchemaBuilder()->getIndexes($table) as $index) {
            if ($index['primary']) {
                return $index['columns'];
            }
        }
        throw new \RuntimeException("$table has no primary key.");
    }

    /** @return list<string> */
    private function booleans(Connection $from, Connection $to, string $table): array
    {
        $columns = [...$from->getSchemaBuilder()->getColumns($table), ...$to->getSchemaBuilder()->getColumns($table)];

        return array_values(array_unique(array_column(array_filter($columns,
            fn ($c) => in_array(strtolower($c['type_name']), ['bool', 'boolean'], true)), 'name')));
    }

    private function copy(Connection $from, Connection $to): void
    {
        foreach (self::SEEDED as $table) {
            $to->table($table)->delete();
        }
        foreach (self::TABLES as $table) {
            $booleans = $this->booleans($from, $to, $table);
            $batch = [];
            foreach ($from->table($table)->when($table === 'fixture_cuts', fn ($q) => $q->orderBy('attempt'))->cursor() as $row) {
                $row = (array) $row;
                foreach ($booleans as $column) {
                    $row[$column] = $row[$column] === null ? null : (bool) $row[$column];
                }
                $batch[] = $row;
                if (count($batch) === 200) {
                    $to->table($table)->insert($batch);
                    $batch = [];
                }
            }
            if ($batch) {
                $to->table($table)->insert($batch);
            }
        }
        if ($to->getDriverName() === 'pgsql') {
            foreach (self::TABLES as $table) {
                if ($sequence = $this->sequence($to, $table)) {
                    // Next value is one above the largest copied ID, or 1 for an empty table.
                    $to->select("SELECT setval(?, COALESCE((SELECT MAX(id) FROM \"$table\"), 0) + 1, false)", [$sequence]);
                }
            }
        }
    }

    private function sequence(Connection $db, string $table): ?string
    {
        return $db->getSchemaBuilder()->hasColumn($table, 'id')
            ? $db->selectOne("SELECT pg_get_serial_sequence(?, 'id') AS name", [$table])->name
            : null;
    }

    /** @return array{0:int,1:string,2:string} rows, key digest, content digest */
    private function digest(Connection $db, string $table, array $keys, array $booleans): array
    {
        $rows = [];
        foreach ($db->table($table)->cursor() as $row) {
            $values = [];
            foreach ((array) $row as $column => $value) {
                $values[$column] = match (true) {
                    $value === null => null,
                    in_array($column, $booleans, true) => (int) (bool) $value,
                    default => (string) $value,
                };
            }
            ksort($values);
            $key = json_encode(array_map(fn ($k) => $values[$k], $keys));
            $rows[$key] = json_encode($values);
        }
        ksort($rows, SORT_STRING);

        return [count($rows), hash('sha256', implode("\n", array_keys($rows))), hash('sha256', implode("\n", $rows))];
    }

    private function compare(Connection $from, Connection $to): bool
    {
        $ok = true;
        $report = [];
        foreach (self::TABLES as $table) {
            $keys = $this->keys($from, $table);
            $booleans = $this->booleans($from, $to, $table);
            [$count, $ids, $content] = $this->digest($from, $table, $keys, $booleans);
            [$copied, $copiedIds, $copiedContent] = $this->digest($to, $table, $keys, $booleans);
            $match = [$count === $copied, $ids === $copiedIds, $content === $copiedContent];
            $ok = $ok && ! in_array(false, $match, true);
            $report[] = [$table, $count, $copied, ...array_map(fn ($m) => $m ? 'match' : 'DIFFERS', $match)];
        }
        if ($to->getDriverName() === 'pgsql') {
            foreach (self::TABLES as $table) {
                if ($sequence = $this->sequence($to, $table)) {
                    $state = $to->selectOne("SELECT last_value, is_called FROM $sequence");
                    $next = $state->is_called ? $state->last_value + 1 : $state->last_value;
                    if ($next <= (int) $to->table($table)->max('id')) {
                        $ok = false;
                        $this->error("Sequence for $table would reuse an existing ID.");
                    }
                }
            }
        }
        $this->table(['Table', 'Source rows', 'Target rows', 'Count', 'IDs', 'Content'], $report);
        $this->line('Skipped as disposable: '.implode(', ', array_diff(self::SKIPPED, ['migrations'])).'.');
        $ok ? $this->info('All tables match.') : $this->error('Transfer verification failed.');

        return $ok;
    }
}
