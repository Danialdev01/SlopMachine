<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

abstract class OwnerCommand extends Command
{
    protected function email(): string
    {
        return Str::lower(trim($this->argument('email')));
    }

    protected function newPassword(): ?string
    {
        $password = $this->secret('Password', false);
        $confirmation = $this->secret('Confirm password', false);
        if (Validator::make(
            ['password' => $password, 'password_confirmation' => $confirmation],
            ['password' => ['required', 'string', 'min:12', 'confirmed']]
        )->fails() || strlen($password) > 72 || str_contains($password, "\0")) {
            $this->error('Passwords must match and contain at least 12 characters and at most 72 bytes.');

            return null;
        }

        return $password;
    }
}
