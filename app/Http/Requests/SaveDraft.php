<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveDraft extends FormRequest
{
    public const FORMATS = ['AI Pet Comedy', 'Talking Objects', 'Impossible ASMR', 'Fruit Drama', 'Animal Stories'];

    public const PLATFORMS = ['YouTube', 'TikTok', 'Instagram'];

    public function rules(): array
    {
        $rules = [
            'title' => ['required', 'string', 'max:100'],
            'format' => ['required', 'string', Rule::in(self::FORMATS)],
            'platform' => ['required', 'string', Rule::in(self::PLATFORMS)],
        ];
        if ($this->isMethod('patch')) {
            $rules['revision'] = ['required', 'integer', 'min:1'];
        }

        return $rules;
    }
}
