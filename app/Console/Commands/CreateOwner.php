<?php

namespace App\Console\Commands;

use App\Services\OwnerProvisioner;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Validator;

final class CreateOwner extends OwnerCommand
{
    protected $signature = 'owner:create {email} {--name=Owner}';

    protected $description = 'Create a private owner, workspace and Malaysian brand';

    public function handle(): int
    {
        $name = trim((string) $this->option('name'));
        $email = $this->email();
        $validator = Validator::make(compact('name', 'email'), [
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
        ]);
        if ($validator->fails()) {
            $this->error($validator->errors()->first());

            return self::FAILURE;
        }
        if (($password = $this->newPassword()) === null) {
            return self::FAILURE;
        }

        try {
            OwnerProvisioner::create($name, $email, $password);
        } catch (UniqueConstraintViolationException) {
            $this->error('Duplicate owner or workspace data. No changes made.');

            return self::FAILURE;
        }
        $this->info('Owner created. Sign in at /login.');

        return self::SUCCESS;
    }
}
