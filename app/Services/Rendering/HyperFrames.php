<?php

namespace App\Services\Rendering;

use App\Services\Projects;
use App\Services\Storyboards;
use App\Services\Templates\TemplateContract;

/** Compile data only. No reference files, user paths or generated markup enter the worker. */
final class HyperFrames
{
    public const BUILD = 'hf-0.10.40-v4';

    /** Builds whose queued or stored manifests remain readable. */
    public const BUILDS = [self::LEGACY_BUILD, 'hf-0.10.40-v2', 'hf-0.10.40-v3', self::BUILD];

    public const MIX = ['lufs' => -14, 'true_peak' => -1, 'music_gap' => [15, 19]];

    public const LEGACY_BUILD = 'hf-0.10.40-v1';

    public static function assets(array $spec): array
    {
        $style = $spec['style'];
        abort_unless($spec['design']['font_asset'] === 'font_default'
            && $spec['design']['characters'] === ($style === 'flat_cartoon' ? ['guide01'] : []), 422,
            'Select an authorized font and character from the local registry.');
        abort_if($spec['audio']['music'] === 'licensed_required', 422, 'No licensed music source is connected. Choose optional or no music.');
        $art = match ($style) {
            'flat_cartoon' => 'cartoon',
            'generative', 'faceless' => $style,
            default => abort(422),
        };

        return [
            ['id' => 'font_default', 'sha256' => '6f56409fd3d64bb85f7d070bce20749db2d66b6d63cec586cc22d1c761be2491'],
            ['id' => $style === 'flat_cartoon' ? 'guide01' : $style, 'sha256' => hash_file('sha256', base_path("workers/hyperframes/compositions/$art.mjs"))],
        ];
    }

    public static function manifest(array $template, string $topic, array $scenes, string $scope, array $input): array
    {
        $spec = TemplateContract::validate($template['spec']);
        $json = json_encode($spec, JSON_THROW_ON_ERROR);
        abort_unless(hash_equals($template['digest'], hash('sha256', $json)), 409);
        abort_unless(trim($topic) !== '' && mb_strlen($topic) <= 160 && ! preg_match('~[<>\x00-\x1f]|://~u', $topic), 422);
        $profile = match ($scope) {
            'full' => 'preview',
            'scene', 'master' => $scope,
            default => abort(422),
        };
        $scenes = Storyboards::renderClips($scenes);
        $duration = array_sum(array_column($scenes, 'duration_ms'));
        if ($scope !== 'scene') {
            Projects::templateDuration($spec, $duration);
        } else {
            abort_unless(count($scenes) === 1, 422);
        }
        $assets = self::assets($spec);
        $palette = $spec['design']['palette'];

        return ['schema' => 'hyperframes.v1', 'build' => self::BUILD, 'digest' => $template['digest'],
            'version' => $template['version'], 'style' => $spec['style'], 'composition' => $spec['renderer']['composition'],
            'language' => $spec['language'], 'topic' => $topic, 'profile' => $profile, 'duration_ms' => $duration,
            'scenes' => $scenes, 'seed' => hexdec(substr(hash('sha256', $template['family_id'].$topic), 0, 7)),
            'silent' => $spec['audio']['voice'] === 'silent', 'safe_area' => [48, 74, 468, 780],
            'voice' => match ($spec['audio']['voice']) {
                'licensed_voice' => 'licensed','silent' => 'silent',default => 'local',
            },
            'visuals' => array_map(fn ($scene) => Storyboards::visuals($scene['duration_ms'], $scene['text']), $scenes),
            'mix' => self::MIX, 'assets' => $assets, 'request' => $input,
            'accent' => end($palette), 'captions' => $spec['captions']];
    }
}
