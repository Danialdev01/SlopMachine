<?php

namespace Tests\Feature;

use App\Http\Requests\SaveDraft;
use App\Services\OwnerProvisioner;
use App\Services\ReferenceTemplates;
use App\Services\Templates\Mapper;
use App\Services\Templates\Scripts;
use App\Services\Templates\TemplateContract;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** PLAN2-11: template.v1 contract, analysis → template mapper, migrations and subject-independent scripts. */
class TemplateSpecTest extends TestCase
{
    use RefreshDatabase;
    use TemplateFixtures;

    private const TRANSCRIPT = 'Why does ice float on water when it is solid';

    private function spec(string $style = 'flat_cartoon', string $language = 'en', array $analysis = []): array
    {
        $revision = (object) ['format' => 'AI Pet Comedy', 'platform' => 'TikTok', 'premises' => json_encode([
            ['character' => 'A goat librarian', 'action' => 'shelves returns before closing', 'location' => 'a village library', 'payoff' => 'stamps its own paw on the last card'],
            ['character' => 'A tortoise courier', 'action' => 'delivers one parcel across a busy road', 'location' => 'a night market', 'payoff' => 'arrives to find the recipient asleep'],
            ['character' => 'A hen night guard', 'action' => 'patrols a quiet car park', 'location' => 'a hospital car park', 'payoff' => 'salutes a moth and clocks off'],
        ])];
        $a = array_replace_recursive($this->cloneAnalysis(), $analysis);

        return Mapper::fromAnalysis($a, $revision, $language, $style, 'formula');
    }

    private function context(): array
    {
        return ['source_texts' => [self::TRANSCRIPT, 'Ice floats because it is less dense than water'],
            'narrative' => ['premise' => 'Why ice floats', 'character' => 'teacher', 'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats'], 'uses' => []];
    }

    private function rejects(array $spec, string $path, array $context = []): void
    {
        try {
            TemplateContract::validate($spec, $context ?: $this->context());
            $this->fail("Expected $path to be rejected");
        } catch (ValidationException $e) {
            $this->assertArrayHasKey($path, $e->errors(), json_encode($e->errors()));
        }
    }

    public function test_the_contract_mirrors_studio_vocabulary_and_mapped_analyses_validate_without_source_material(): void
    {
        $schema = TemplateContract::schema();
        $this->assertSame('template.v1', $schema['properties']['schema']['const']);
        $this->assertSame(SaveDraft::FORMATS, $schema['properties']['format']['enum']);
        $this->assertSame(SaveDraft::PLATFORMS, $schema['properties']['platform']['enum']);
        $this->assertSame(TemplateContract::STYLES, $schema['properties']['style']['enum']);
        $this->assertSame(array_map(fn ($s) => "$s.v1", TemplateContract::STYLES), $schema['properties']['renderer']['properties']['composition']['enum']);

        foreach (TemplateContract::STYLES as $style) {
            foreach (['en', 'ms'] as $language) {
                $spec = TemplateContract::validate($this->spec($style, $language, ['hook' => ['statement' => self::TRANSCRIPT]]), $this->context());
                $json = json_encode($spec);
                // The analysis, transcript and opening statement stay out of the reusable revision.
                $this->assertArrayNotHasKey('analysis', $spec);
                $this->assertStringNotContainsString('float', $json);
                $this->assertStringNotContainsString('waterline', $json);
                $this->assertSame([$style, "$style.v1", $language], [$spec['style'], $spec['renderer']['composition'], $spec['language']]);
                $this->assertContains('source wording', $spec['exclusions']);
            }
        }
        // A 2 s reference still yields a valid short output; long references map to extended bands; 60 s is short.
        $this->assertSame([15000, 15000], $this->spec()['parameters']['duration_ms']);
        $this->assertSame([[48000, 60000], [61000, 74000], [144000, 180000]], [Mapper::duration(60000), Mapper::duration(61000), Mapper::duration(180000)]);
        // Observed cuts are grouped: nine beats become at most eight, two become three.
        $this->assertCount(5, Mapper::group(range(1, 9)));
        $this->assertSame(['open', 'close', 'reveal'], Mapper::group(['open', 'close']));
        $this->assertSame([3, 3], $this->spec()['parameters']['shots']);
        $this->assertSame([800, 1800], $this->spec()['parameters']['hook_ms']);
    }

    public function test_original_premises_exclusions_topic_slots_style_profiles_and_ranges_are_enforced(): void
    {
        $base = $this->spec();
        $set = function (string $path, mixed $value) use ($base) {
            $spec = $base;
            data_set($spec, $path, $value);

            return $spec;
        };

        // Original premises: not the reference's, and different from each other.
        $this->rejects($set('premises.0.character', 'teacher'), 'template.premises.0.character');
        $this->rejects($set('premises.1.location', 'a village library'), 'template.premises.1.location');
        $this->rejects($set('premises', array_slice($base['premises'], 0, 2)), 'template.premises');
        // Exclusions: source wording always; artwork and audio unless an authorized reconstruction's rights allow them.
        $this->rejects($set('exclusions', ['source artwork', 'source audio']), 'template.exclusions');
        $this->rejects($set('exclusions', ['source wording', 'source audio']), 'template.exclusions');
        $reconstruction = $set('mode', 'reconstruction');
        $reconstruction['exclusions'] = ['source wording', 'source shot order'];
        $this->rejects($reconstruction, 'template.exclusions', ['uses' => ['footage']] + $this->context());
        $this->assertSame('reconstruction', TemplateContract::validate($reconstruction, ['uses' => ['footage', 'music']] + $this->context())['mode']);
        // Topic slots.
        $this->rejects($set('hook', 'Open with {secret} about {topic}'), 'template.hook');
        $this->rejects($set('beats.1', 'Explain {topic'), 'template.beats.1');
        $this->rejects($set('topic.exclude', ['Science']), 'template.topic.exclude');
        $this->rejects($set('topic.include', []), 'template.topic.include');
        $this->assertSame('Challenge {audience} about {topic}', TemplateContract::validate($set('hook', 'Challenge {audience} about {topic}'), $this->context())['hook']);
        // Style profiles.
        $this->rejects($set('design.characters', []), 'template.design.characters');
        $faceless = $this->spec('faceless');
        $faceless['design']['characters'] = ['guide01'];
        $this->rejects($faceless, 'template.design.characters');
        $faceless = $this->spec('faceless');
        $faceless['audio']['voice'] = 'silent';
        $this->rejects($faceless, 'template.audio.voice');
        $faceless = $this->spec('faceless');
        $faceless['qa']['require_sources'] = false;
        $this->rejects($faceless, 'template.qa.require_sources');
        $this->rejects($set('renderer.composition', 'generative.v1'), 'template.renderer.composition');
        $silent = $this->spec('generative');
        $this->assertSame('silent', $silent['audio']['voice']);
        TemplateContract::validate($silent, $this->context());
        // Ranges and structure.
        $this->rejects($set('parameters.duration_ms', [14000, 30000]), 'template.parameters.duration_ms.0');
        $this->rejects($set('parameters.duration_ms', [40000, 30000]), 'template.parameters.duration_ms');
        $this->rejects($set('parameters.hook_ms', [0, 5001]), 'template.parameters.hook_ms.1');
        $this->rejects($set('parameters.shots', [1, 31]), 'template.parameters.shots.1');
        $this->rejects($set('beats', ['a', 'b']), 'template.beats');
        $this->rejects($set('beats', ['a', 'b', 'c', 'd']), 'template.beats');
        $this->rejects([...$base, 'analysis' => $this->cloneAnalysis()], 'template');
        $this->rejects($set('audience', '<b>Kids</b>'), 'template.audience');
        $this->rejects($set('design.font_asset', 'https://fonts.example.invalid/a.woff'), 'template.design.font_asset');
        // No reusable text repeats the reference wording.
        $this->rejects($set('hook', self::TRANSCRIPT), 'template.hook');
        $this->rejects($set('beats.0', 'it is less dense than water'), 'template.beats.0');
    }

    public function test_two_subjects_yield_distinct_scripts_with_matching_creative_rules(): void
    {
        foreach (['en' => ['volcanic glass', 'tide pools'], 'ms' => ['kaca gunung berapi', 'kolam pasang surut']] as $language => [$first, $second]) {
            foreach (TemplateContract::STYLES as $style) {
                $spec = $this->spec($style, $language);
                $spec['parameters']['duration_ms'] = [30000, 45000];
                $a = Scripts::draft($spec, $first);
                $b = Scripts::draft($spec, $second);
                $this->assertSame($a['rules_digest'], $b['rules_digest']);
                $this->assertSame($a['rules'], $b['rules']);
                $this->assertSame(array_map(fn ($s) => [$s['beat'], $s['start_ms'], $s['end_ms']], $a['scenes']), array_map(fn ($s) => [$s['beat'], $s['start_ms'], $s['end_ms']], $b['scenes']));
                $this->assertEmpty(array_intersect(array_column($a['scenes'], 'narration'), array_column($b['scenes'], 'narration')), 'Scripts must differ');
                $this->assertNotSame($a['hook'], $b['hook']);
                foreach ([[$a, $first], [$b, $second]] as [$script, $subject]) {
                    $this->assertSame([0, 30000, $language, $style], [$script['scenes'][0]['start_ms'], end($script['scenes'])['end_ms'], $script['language'], $script['style']]);
                    $this->assertSame($spec['parameters']['hook_ms'][1], $script['scenes'][0]['end_ms']);
                    $this->assertCount(count($spec['beats']), $script['scenes']);
                    foreach ($script['scenes'] as $scene) {
                        $this->assertStringContainsString($subject, $scene['narration']);
                        $this->assertFalse(ReferenceTemplates::copies($scene['narration'], self::TRANSCRIPT));
                    }
                }
            }
        }
        $this->expectException(ValidationException::class);
        Scripts::draft($this->spec(), 'unverified claims about ice');
    }

    public function test_migrations_and_registration_store_one_validated_spec_per_version(): void
    {
        Storage::fake('local');
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $brand = DB::table('brands')->sole();
        foreach (['source_id', 'lock_version', 'archived_at', 'revoked_at', 'duplicated_from_id'] as $column) {
            $this->assertTrue(Schema::hasColumn('template_families', $column), $column);
        }
        $this->assertTrue(Schema::hasColumns('reference_templates', ['origin', 'based_on_id']));
        $this->assertTrue(Schema::hasColumn('template_specs', 'schema'));
        $this->assertTrue(Schema::hasTable('template_operations'));
        $family = $this->family($brand, $owner->id, 'Bubbles in honey', ['language' => 'ms', 'style' => 'generative']);
        $row = DB::table('template_families')->find($family['family']);
        $this->assertSame([$family['source'], 1, 'not_refined'], [$row->source_id, (int) $row->lock_version, $row->stage]);
        $spec = DB::table('template_specs')->find($family['revision']);
        $this->assertSame(['template.v1', hash('sha256', $spec->spec)], [$spec->schema, $spec->digest]);
        TemplateContract::validate(json_decode($spec->spec, true));
        $this->assertSame('analysis', DB::table('reference_templates')->find($family['revision'])->origin);
        // Unique (brand, family, version).
        $copy = (array) DB::table('reference_templates')->find($family['revision']);
        $this->expectException(UniqueConstraintViolationException::class);
        DB::table('reference_templates')->insert([...$copy, 'id' => (string) Str::uuid()]);
    }
}
