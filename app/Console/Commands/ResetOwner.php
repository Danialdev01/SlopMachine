<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ResetOwner extends OwnerCommand
{
    protected $signature = 'owner:reset {email}';

    protected $description = 'Reset a local owner password and revoke sessions';

    public function handle(): int
    {
        $user = User::where('email', $this->email())->whereIn('id',
            DB::table('workspace_members')->join('roles', 'roles.id', '=', 'workspace_members.role_id')
                ->where('roles.name', 'owner')->select('user_id')
        )->first();
        if (! $user) {
            $this->error('Owner not found.');

            return self::FAILURE;
        }
        if (($password = $this->newPassword()) === null) {
            return self::FAILURE;
        }
        DB::transaction(function () use ($user, $password) {
            $user->password = $password;
            $user->setRememberToken(Str::random(60));
            $user->save();
            DB::table('sessions')->where('user_id', $user->id)->delete();
        });
        $this->info('Password changed. Sign in again.');

        return self::SUCCESS;
    }
}
