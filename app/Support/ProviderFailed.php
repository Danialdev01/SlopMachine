<?php

namespace App\Support;

/** The provider finished the job as failed. Any charge is already posted. Retried within the step's bound. */
final class ProviderFailed extends \RuntimeException {}
