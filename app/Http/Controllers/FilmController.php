<?php

namespace App\Http\Controllers;

use App\Services\External\ElevenLabs;
use App\Services\External\Services;
use App\Services\Films\FilmContract;
use App\Services\Films\FilmPrompt;
use App\Services\Films\FilmRevision;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\Films\InvalidFilm;
use App\Services\Films\SkillKit;
use App\Services\Films\Writers;
use App\Services\Studio;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The New video page: idea, research and draft, preview, generate, publish. */
final class FilmController extends StudioController
{
    public function storeIdea(Request $request, ?string $film = null): RedirectResponse
    {
        return $this->audited($request, $film ? 'film.update' : 'film.create', $film, function () use ($request, $film) {
            $brand = $this->destination($request);
            $row = $film ? Films::find($brand, $film) : null;
            $data = $request->validate([
                'title' => 'required|string|max:100', 'description' => 'required|string|max:4000', 'language' => 'required|in:en,ms', 'seconds' => 'required|integer|min:30|max:180',
                'links' => 'sometimes|array|max:'.Films::LIMITS['links'], 'links.*' => ['string', 'max:500', 'url:http,https'],
                'images' => 'sometimes|array|max:'.Films::LIMITS['images'], 'images.*' => 'file|mimes:jpg,jpeg,png,webp|max:'.Films::LIMITS['image_mb'] * 1024,
                'keep' => 'sometimes|array|max:'.Films::LIMITS['images'], 'keep.*' => 'uuid',
                'writer' => 'required|string|max:64', 'model' => 'nullable|string|max:100',
            ], ['links.*.url' => 'Use a full web address that starts with https://.']);
            $model = $this->model($brand, $data['writer'], $data['model'] ?? null);
            $id = Films::save($brand, $row, ['links' => array_values(array_unique($data['links'] ?? [])), 'model' => $model] + $data, $request->file('images', []), $data['keep'] ?? []);
            Studio::audit($request, $film ? 'film.update' : 'film.create', $brand, $id);

            return redirect("/create/$id");
        });
    }

    /** The checked model for a saved AI choice, or null for copy and paste. */
    private function model(object $brand, string $id, ?string $model): ?string
    {
        $writer = collect(Writers::options($brand))->firstWhere('id', $id);
        if (! $writer || ! $writer['ready']) {
            throw ValidationException::withMessages(['writer' => $writer['reason'] ?? 'Choose an AI from the list.']);
        }
        $models = array_column($writer['models'], 'id');
        if ($models && ! in_array($model, $models, true)) {
            throw ValidationException::withMessages(['model' => 'Choose a model from the list.']);
        }

        return $models ? $model : null;
    }

    /** Ask the chosen AI for one change in one step. */
    public function ask(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['task' => ['required', Rule::in(array_keys(FilmRevision::TASKS))], 'wish' => 'nullable|string|max:2000',
            'shots' => 'sometimes|array|max:40', 'shots.*' => 'integer|min:0|max:39', 'writer' => 'required|string|max:64', 'model' => 'nullable|string|max:100']);

        return $this->act($request, $film, 'ask', function ($brand, $row) use ($data) {
            if ($data['writer'] === Writers::MANUAL) {
                throw ValidationException::withMessages(['writer' => 'Choose a connected AI.']);
            }
            if ($data['task'] !== 'idea' && $row->plan === null) {
                throw ValidationException::withMessages(['film' => 'Write the draft first.']);
            }
            if (in_array($data['task'], ['script', 'look'], true) && blank($data['wish'] ?? null)) {
                throw ValidationException::withMessages(['wish' => 'Say what should change.']);
            }
            $row = Films::writer($brand, $row, $data['writer'], $this->model($brand, $data['writer'], $data['model'] ?? null));
            Films::start($brand, $row, 'ask', ['task' => $data['task'], 'wish' => trim($data['wish'] ?? ''), 'shots' => array_map('intval', $data['shots'] ?? [])]
                + ($data['task'] === 'idea' ? ['before' => ['title' => $row->title, 'description' => $row->description]] : []));
        });
    }

    public function undo(Request $request, string $film): RedirectResponse
    {
        return $this->act($request, $film, 'undo', fn ($brand, $row) => Films::undo($brand, $row));
    }

    /** Remember the AI without starting work, for copy and paste. */
    public function writer(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['writer' => 'required|string|max:64', 'model' => 'nullable|string|max:100']);

        return $this->act($request, $film, 'writer', fn ($brand, $row) => Films::writer($brand, $row, $data['writer'], $this->model($brand, $data['writer'], $data['model'] ?? null)));
    }

    public function draft(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['writer' => 'sometimes|string|max:64', 'model' => 'nullable|string|max:100']);

        return $this->act($request, $film, 'draft', function ($brand, $row) use ($data) {
            if (isset($data['writer'])) {
                $row = Films::writer($brand, $row, $data['writer'], $this->model($brand, $data['writer'], $data['model'] ?? null));
            }
            if ($row->writer === 'manual') {
                throw ValidationException::withMessages(['film' => 'Copy the prompt and paste the reply, or choose a connected AI.']);
            }
            Films::start($brand, $row, 'draft');
        });
    }

    public function prompt(Request $request, string $film): JsonResponse
    {
        $row = Films::find(Studio::current($request), $film);

        return response()->json(['prompt' => FilmPrompt::draft($row, count(json_decode($row->images, true)))]);
    }

    public function import(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['reply' => 'required|string|max:'.FilmContract::MAX_BYTES]);

        return $this->act($request, $film, 'import', fn ($brand, $row) => Films::plan($brand, $row, json_decode(FilmWorker::planned($row, $this->checked(fn () => FilmContract::parse($data['reply']), 'reply'))['plan'], true), (int) $row->version));
    }

    public function plan(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['version' => 'required|integer|min:1', 'plan' => 'required|array']);

        return $this->act($request, $film, 'plan', fn ($brand, $row) => Films::plan($brand, $row, $this->checked(fn () => FilmContract::check($data['plan']), 'plan'), (int) $data['version']));
    }

    private function checked(callable $read, string $field): array
    {
        try {
            return $read();
        } catch (InvalidFilm $e) {
            throw ValidationException::withMessages([$field => $e->getMessage()]);
        }
    }

    public function template(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['template' => ['required', Rule::in([SkillKit::ID])]]);

        return $this->act($request, $film, 'template', fn ($brand, $row) => Films::choose($brand, $row, $data['template']));
    }

    public function preview(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['shots' => 'sometimes|array|min:1|max:40', 'shots.*' => 'integer|min:0|max:39']);

        return $this->act($request, $film, 'preview', function ($brand, $row) use ($data) {
            $this->drawable($row);
            $shots = array_values(array_intersect($data['shots'] ?? Films::stale($row), array_keys(json_decode($row->plan, true)['shots'])));
            Films::start($brand, $row, 'preview', ['shots' => $shots ?: array_keys(json_decode($row->plan, true)['shots'])]);
        });
    }

    public function approve(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(['version' => 'required|integer'] + self::voice());

        return $this->act($request, $film, 'approve', function ($brand, $row) use ($data) {
            $this->drawable($row);
            if ((int) $data['version'] !== (int) $row->version || Films::stale($row)) {
                throw ValidationException::withMessages(['film' => 'The preview does not match the latest draft. Update the preview first.']);
            }
            Films::approve($brand, $row);
            $this->generate($brand, Films::find($brand, $row->id), $data);
        });
    }

    public function video(Request $request, string $film): RedirectResponse
    {
        $data = $request->validate(self::voice());

        return $this->act($request, $film, 'video', function ($brand, $row) use ($data) {
            $this->drawable($row);
            if ($row->approved === null || (int) $row->approved !== (int) $row->version) {
                throw ValidationException::withMessages(['film' => 'Approve the preview first.']);
            }
            $this->generate($brand, $row, $data);
        });
    }

    private static function voice(): array
    {
        return ['voice' => 'sometimes|in:studio,elevenlabs', 'voice_model' => ['nullable', 'string', Rule::in(array_keys(ElevenLabs::MODELS))]];
    }

    /** The voice is decided here, so the owner gets the one shown next to the button. */
    private function generate(object $brand, object $row, array $data): void
    {
        $reason = Services::blocked($brand, 'elevenlabs');
        $voice = $data['voice'] ?? ($reason ? 'studio' : 'elevenlabs');
        if ($voice === 'elevenlabs' && $reason) {
            throw ValidationException::withMessages(['voice' => $reason]);
        }
        Films::start($brand, $row, 'video', $voice === 'studio' ? [] : ['narrator' => array_filter(['model_id' => $data['voice_model'] ?? null]) + ElevenLabs::narrator($brand)]);
    }

    private function drawable(object $row): void
    {
        $reason = match (true) {
            $row->plan === null => 'Write the draft first.',
            $row->template === null => 'Choose a template first.',
            default => SkillKit::reason(),
        };
        if ($reason) {
            throw ValidationException::withMessages(['film' => $reason]);
        }
    }

    public function cancel(Request $request, string $film): RedirectResponse
    {
        return $this->act($request, $film, 'cancel', fn ($brand, $row) => Films::cancel($row));
    }

    public function remove(Request $request, string $film): RedirectResponse
    {
        $this->act($request, $film, 'delete', fn ($brand, $row) => Films::delete($brand, $row));

        return redirect('/create');
    }

    public function status(Request $request, string $film): JsonResponse
    {
        $brand = Studio::current($request);

        return response()->json(['film' => Films::read($brand, Films::find($brand, $film))]);
    }

    public function file(Request $request, string $film, string $name): BinaryFileResponse
    {
        $row = Films::find(Studio::current($request), $film);
        $path = Films::file($row, $name);
        abort_unless($path, 404);
        $headers = ['Content-Type' => str_ends_with($name, '.mp4') ? 'video/mp4' : 'image/jpeg', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store', 'Cross-Origin-Resource-Policy' => 'same-origin'];

        return ($request->boolean('download') ? response()->download($path, (Str::slug($row->title) ?: 'video').strrchr($name, '.'), $headers) : response()->file($path, $headers))->setPrivate();
    }

    private function act(Request $request, string $film, string $action, callable $work): RedirectResponse
    {
        return $this->audited($request, "film.$action", $film, function () use ($request, $film, $action, $work) {
            $brand = $this->destination($request);
            $work($brand, Films::find($brand, $film));
            Studio::audit($request, "film.$action", $brand, $film);

            return back();
        });
    }
}
