<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class OwnerProvisioner
{
    public static function create(string $name, string $email, #[\SensitiveParameter] string $password): User
    {
        return DB::transaction(function () use ($name, $email, $password) {
            $user = User::create(['name' => trim($name), 'email' => Str::lower(trim($email)), 'password' => $password]);
            $workspace = (string) Str::uuid();
            $timestamps = ['created_at' => now(), 'updated_at' => now()];
            DB::table('workspaces')->insert([
                'id' => $workspace, 'name' => 'Personal studio', ...$timestamps,
            ]);
            DB::table('workspace_members')->insert([
                'id' => (string) Str::uuid(),
                'workspace_id' => $workspace,
                'user_id' => $user->id,
                'role_id' => DB::table('roles')->where('name', 'owner')->sole()->id,
                ...$timestamps,
            ]);
            DB::table('brands')->insert([
                'id' => (string) Str::uuid(),
                'workspace_id' => $workspace,
                'name' => 'Malaysia',
                'market' => 'MY',
                'locale' => 'ms',
                'timezone' => 'Asia/Kuala_Lumpur',
                ...$timestamps,
            ]);

            return $user->refresh();
        });
    }
}
