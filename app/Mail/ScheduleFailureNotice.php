<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Plain failure notice for one schedule. Only sent when the studio's email switch is on. */
class ScheduleFailureNotice extends Mailable
{
    public function __construct(public string $schedule, public string $reason) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Schedule needs attention: '.$this->schedule);
    }

    public function content(): Content
    {
        return new Content(htmlString: '<p>'.e($this->schedule).'</p><p>'.e($this->reason).'</p><p>Open Calendar in your studio for details.</p>');
    }
}
