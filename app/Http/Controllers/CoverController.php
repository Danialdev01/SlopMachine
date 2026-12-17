<?php

namespace App\Http\Controllers;

use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use App\Services\Spend;
use App\Services\Studio;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Owner-operated image generation. No provider credentials or source frames leave the server. */
final class CoverController extends Controller
{
    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($brand->id === $request->input('brand_id'), 404);

        return $brand;
    }

    public function quote(Request $request, string $revision): array
    {
        $brand = $this->brand($request);
        $data = PlanTemplates::approved($brand, $revision);
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && strlen($key) >= 8 && strlen($key) <= 128, 422, 'Provide a request key.');
        $scope = ['brand_id' => $brand->id, 'user_id' => $request->user()->id, 'request_key' => hash('sha256', $key)];
        DB::table('production_quotes')->insertOrIgnore($scope + [
            'id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'operation' => 'cover', 'provider' => 'owner_handoff',
            'revision_id' => $revision, 'revision_digest' => $data['digest'], 'previous_cover' => $data['cover_id'],
            'max_minor' => 0, 'currency' => Spend::CURRENCY, 'expires_at' => now()->addHour(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $quote = DB::table('production_quotes')->where($scope)->sole();
        abort_unless($quote->revision_id === $revision && ! $quote->cancelled_at, 409, 'Request key already used.');

        return ['id' => $quote->id, 'expires_at' => $quote->expires_at, 'max_minor' => 0, 'currency' => $quote->currency, 'digest' => $quote->revision_digest];
    }

    private function change(Request $request, string $id, callable $operation): array
    {
        return DB::transaction(function () use ($request, $id, $operation) {
            $brand = $this->brand($request);
            $q = DB::table('production_quotes')->where(['brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'user_id' => $request->user()->id, 'operation' => 'cover', 'provider' => 'owner_handoff', 'max_minor' => 0])->lockForUpdate()->find($id);
            abort_unless($q, 404);
            $data = PlanTemplates::approved($brand, $q->revision_id);
            abort_if($q->cancelled_at || ! $q->result_id && now()->gte($q->expires_at) || ! hash_equals($q->revision_digest, $data['digest']), 409, 'Request a new cover for this revision.');

            return $operation($brand, $q, $data);
        });
    }

    public function confirm(Request $request, string $quote): array
    {
        $request->validate(['digest' => 'required|string|size:64', 'max_minor' => 'required|integer|in:0', 'provider' => 'required|in:owner_handoff']);

        return $this->change($request, $quote, function ($brand, $q, $data) use ($request) {
            abort_unless(hash_equals($q->revision_digest, $request->input('digest')), 409, 'Revision changed.');
            if (! $q->confirmed_at) {
                DB::table('production_quotes')->where('id', $q->id)->update(['confirmed_at' => now(), 'updated_at' => now()]);
                Studio::audit($request, 'cover.confirm', $brand, $q->id);
            }
            $style = match ($data['spec']['style'] ?? '') {
                'generative' => 'abstract geometric shapes, rhythmic flowing lines and contrasting scales',
                'flat_cartoon' => 'original flat cartoon art with clean outlines and a simple expressive pose',
                default => 'a faceless editorial illustration with one bold visual metaphor and crisp cut-paper shapes'
            };

            return ['prompt' => "Design an original 9:16 vertical cover for a short video series. Use $style. Keep the focal subject inside the central 70%, with clear negative space and strong contrast at thumbnail size. No lettering, logos, watermarks or copied characters. Series theme: ".Str::limit($data['spec']['name'] ?? $data['name'], 160, '')];
        });
    }

    public function cancel(Request $request, string $quote): array
    {
        return $this->change($request, $quote, function ($brand, $q) {
            abort_if($q->result_id, 409);
            DB::table('production_quotes')->where('id', $q->id)->update(['cancelled_at' => now(), 'updated_at' => now()]);

            return ['cancelled' => true];
        });
    }

    public function image(Request $request, string $quote): array
    {
        $request->validate(['rights' => 'accepted', 'image' => 'required|file|mimes:png,jpg,jpeg|max:8192|dimensions:min_width=540,min_height=960,max_width=3072,max_height=4096']);

        return $this->change($request, $quote, function ($brand, $q, $data) use ($request) {
            abort_unless($q->confirmed_at, 409, 'Confirm this revision first.');
            $path = $request->file('image')->getRealPath();
            $digest = hash_file('sha256', $path);
            if ($q->result_id) {
                abort_unless(hash_equals($q->input_digest, $digest), 409, 'This request already has a different cover.');

                return ['id' => $q->result_id];
            }
            $family = DB::table('template_families')->lockForUpdate()->find($data['family_id']);
            abort_unless($family->approved_id === $q->revision_id && $family->cover_id === $q->previous_cover && $family->stage !== 'archived', 409, 'The cover or revision changed. Refresh before continuing.');
            [$w,$h] = getimagesize($path);
            if ($w >= $h || ! ($img = @imagecreatefromstring(file_get_contents($path)))) {
                throw ValidationException::withMessages(['image' => 'Use a portrait JPEG or PNG.']);
            }
            $width = min($w, (int) floor($h * 9 / 16));
            $height = min($h, (int) floor($w * 16 / 9));
            $output = imagecreatetruecolor(540, 960);
            imagecopyresampled($output, $img, 0, 0, intdiv($w - $width, 2), intdiv($h - $height, 2), 540, 960, $width, $height);
            $tmp = tmpfile();
            try {
                abort_unless(imagejpeg($output, $tmp, 92), 503);
                fflush($tmp);
                $id = PlanAssets::store($brand, $q->revision_id, stream_get_meta_data($tmp)['uri']);
            } finally {
                fclose($tmp);
            }
            DB::table('template_families')->where('id', $family->id)->update(['cover_id' => $id, 'updated_at' => now()]);
            DB::table('production_quotes')->where('id', $q->id)->update(['result_id' => $id, 'input_digest' => $digest, 'updated_at' => now()]);
            Studio::audit($request, 'cover.import', $brand, $id);

            return ['id' => $id];
        });
    }
}
