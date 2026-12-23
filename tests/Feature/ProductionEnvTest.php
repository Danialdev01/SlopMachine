<?php

namespace Tests\Feature;

use Dotenv\Dotenv;
use PHPUnit\Framework\TestCase;

final class ProductionEnvTest extends TestCase
{
    public function test_production_template_is_locked_down(): void
    {
        $env = Dotenv::parse(file_get_contents(dirname(__DIR__, 2).'/.env.production.example'));
        foreach ([
            'APP_ENV' => 'production', 'APP_DEBUG' => 'false', 'SESSION_SECURE_COOKIE' => 'true',
            'SESSION_ENCRYPT' => 'true', 'SESSION_HTTP_ONLY' => 'true', 'OUTBOUND_PAUSED' => 'true',
            'MODAL_GPU_ENABLED' => 'false', 'SCHEDULED_DELIVERY' => 'false', 'YOUTUBE_PUBLIC_RELEASE' => 'false',
            'DB_CONNECTION' => 'pgsql', 'APP_KEY' => '', 'DB_PASSWORD' => '', 'REDIS_PASSWORD' => '',
        ] as $key => $value) {
            self::assertSame($value, $env[$key], $key);
        }
        self::assertStringStartsWith('https://', $env['APP_URL']);
        foreach (['DB_HOST', 'REDIS_HOST'] as $host) {
            self::assertNotContains($env[$host], ['127.0.0.1', 'localhost', '0.0.0.0', ''], $host);
            self::assertDoesNotMatchRegularExpression('/^\d+\.\d+\.\d+\.\d+$/', $env[$host], "$host should be a private service name");
        }
    }
}
