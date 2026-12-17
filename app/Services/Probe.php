<?php

namespace App\Services;

use App\Jobs\RunProbe;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Probe
{
    public static function start(string $brandId, ?string $trace = null): string
    {
        $owner = DB::table('brands as b')->join('workspace_members as m', 'm.workspace_id', '=', 'b.workspace_id')
            ->join('roles as r', 'r.id', '=', 'm.role_id')->join('users as u', 'u.id', '=', 'm.user_id')
            ->where('r.name', 'owner')->where('u.is_active', true)->where('b.id', $brandId)
            ->select('m.user_id', 'm.workspace_id')->sole();
        $id = (string) Str::uuid();
        DB::table('workflow_probes')->insert([
            'id' => $id, 'brand_id' => $brandId, 'workspace_id' => $owner->workspace_id,
            'user_id' => $owner->user_id, 'available_at' => now(), 'trace_id' => $trace,
        ]);
        RunProbe::dispatch($id)->afterCommit();

        return $id;
    }

    public static function sweep(): int
    {
        $ids = DB::table('workflow_probes')->whereIn('state', ['pending', 'running'])
            ->where('available_at', '<=', now())->orderBy('available_at')->limit(50)->pluck('id');
        foreach ($ids as $id) {
            RunProbe::dispatch($id);
        }

        return $ids->count();
    }

    private static function authorized(object $row): bool
    {
        return DB::table('workspace_members as m')->join('users as u', 'u.id', '=', 'm.user_id')
            ->join('roles as r', 'r.id', '=', 'm.role_id')
            ->where('m.user_id', $row->user_id)->where('m.workspace_id', $row->workspace_id)
            ->where('u.is_active', true)->where('r.name', 'owner')->lockForUpdate()->first(['m.id']) !== null;
    }

    public static function claim(string $id): ?int
    {
        return DB::transaction(function () use ($id) {
            $query = DB::table('workflow_probes')->where('id', $id);
            $row = (clone $query)->whereIn('state', ['pending', 'running'])->where('available_at', '<=', now())->lockForUpdate()->first();
            if (! $row) {
                return null;
            }
            DB::table('probe_attempts')->where('probe_id', $id)->where('state', 'running')->update(['state' => 'expired']);
            if ($row->generation >= 3 || ! self::authorized($row)) {
                $query->update(['state' => 'blocked']);

                return null;
            }
            $generation = $row->generation + 1;
            $query->update(['state' => 'running', 'generation' => $generation, 'available_at' => now()->addSeconds(30)]);
            DB::table('probe_attempts')->insert(['probe_id' => $id, 'generation' => $generation, 'state' => 'running']);

            return $generation;
        }, 3);
    }

    public static function complete(string $id, int $generation, string $digest): bool
    {
        return DB::transaction(function () use ($id, $generation, $digest) {
            $query = DB::table('workflow_probes')->where('id', $id)->where('generation', $generation)
                ->where('state', 'running')->where('available_at', '>', now());
            $row = (clone $query)->lockForUpdate()->first();
            if (! $row || ! self::authorized($row) || ! hash_equals(hash('sha256', $row->version.'/'.$id), $digest)) {
                return false;
            }
            if (! $query->update(['state' => 'completed', 'digest' => $digest])) {
                return false;
            }
            DB::table('probe_attempts')->where('probe_id', $id)->where('generation', $generation)->update(['state' => 'accepted']);
            DB::table('studio_events')->insert([
                'trace_id' => $row->trace_id ?? $id, 'user_id' => $row->user_id, 'workspace_id' => $row->workspace_id,
                'brand_id' => $row->brand_id, 'action' => 'probe.completed', 'revision' => $generation,
            ]);

            return true;
        }, 3);
    }
}
