<?php

// T5 hidden checks (control task): editing a reply keeps its previous text;
// moderators and admins get an "Edit history" link on edited replies and a page
// listing previous versions newest first; everyone else gets a 403; saving
// unchanged text adds no version. Edits go through the existing EditReply
// Livewire component, as the repository's own tests do.

use App\Livewire\EditReply;
use App\Models\Reply;
use App\Models\Thread;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Tests\TestCase;

require_once __DIR__.'/AcceptanceHelpers.php';

uses(TestCase::class);
uses(RefreshDatabase::class);

const T5_V1 = 'Alpha version of my reply text';
const T5_V2 = 'Bravo version of my reply text';
const T5_V3 = 'Charlie version of my reply text';

/** An edited reply (V1 -> V2 -> V2 unchanged -> V3) next to one never edited. */
function t5_fixture(TestCase $test): array
{
    $author = User::factory()->create(['username' => 'replyauthor']);
    $thread = Thread::factory()->create(['subject' => 'History thread', 'slug' => 'history-thread']);
    // Both replies were posted a day ago and the unedited one never touched since,
    // as on a real forum. ReplyFactory gives a random past created_at with
    // updated_at = now, which the app's own Reply::isUpdated() (updated_at >
    // created_at) reads as "edited": a link placed in the existing "Last updated"
    // block would then show on the unedited reply too.
    $posted = ['created_at' => now()->subDay(), 'updated_at' => now()->subDay()];
    $reply = Reply::factory()->create(['author_id' => $author->id, 'replyable_id' => $thread->id, 'replyable_type' => Thread::TABLE, 'body' => T5_V1, ...$posted]);
    Reply::factory()->create(['replyable_id' => $thread->id, 'replyable_type' => Thread::TABLE, 'body' => 'A reply nobody edited', ...$posted]);

    $test->actingAs($author);
    foreach ([T5_V2, T5_V2, T5_V3] as $body) {
        Livewire::test(EditReply::class, ['reply' => $reply->fresh()])->call('updateReply', $body)->assertHasNoErrors();
    }
    auth()->logout();

    return [$author, $thread, $reply];
}

/** The history page URL as a moderator finds it on the thread page. */
function t5_history_url(TestCase $test): ?string
{
    $links = collect(acc_links($test->get('/forum/history-thread')->assertOk()->getContent()))
        ->filter(fn ($l) => preg_match('/edit\s+history/i', $l['text']));

    return $links->count() === 1 ? acc_path(html_entity_decode($links->first()['href'])) : null;
}

test('T5: an edit keeps the old text, and a moderator can read it newest first', function () {
    t5_fixture($this);
    $this->loginAsModerator(['email' => 'moderator@example.com', 'username' => 'moderator']);

    $url = t5_history_url($this);
    expect($url)->not->toBeNull('a moderator does not see exactly one "Edit history" link (one edited reply, one not)');

    $text = acc_text($this->get($url)->assertOk()->getContent());
    expect($text)->toContain(T5_V1)->toContain(T5_V2);
    expect(strpos($text, T5_V2))->toBeLessThan(strpos($text, T5_V1), 'versions are not listed newest first');
});

test('T5: an admin can read the history too', function () {
    t5_fixture($this);
    $this->loginAsAdmin(['email' => 'admin@example.com', 'username' => 'admin']);

    $url = t5_history_url($this);
    expect($url)->not->toBeNull();
    expect(acc_text($this->get($url)->assertOk()->getContent()))->toContain(T5_V1);
});

test('T5: saving unchanged text adds no version', function () {
    t5_fixture($this);
    $this->loginAsModerator(['email' => 'moderator@example.com', 'username' => 'moderator']);

    $text = acc_text($this->get(t5_history_url($this))->assertOk()->getContent());
    expect(substr_count($text, T5_V2))->toBe(1, 'the unchanged save was stored as a version');
});

test('T5: the author does not see the link and gets a 403', function () {
    [$author] = t5_fixture($this);
    $this->loginAsModerator(['email' => 'moderator@example.com', 'username' => 'moderator']);
    $url = t5_history_url($this);
    auth()->logout();

    $this->actingAs($author);
    $page = $this->get('/forum/history-thread')->getContent();
    expect(acc_link($page, '/edit\s+history/i'))->toBeNull('the author sees the "Edit history" link');
    $this->get($url)->assertForbidden();
});

test('T5: another user gets a 403', function () {
    t5_fixture($this);
    $this->loginAsModerator(['email' => 'moderator@example.com', 'username' => 'moderator']);
    $url = t5_history_url($this);
    auth()->logout();

    $this->login(['email' => 'other@example.com', 'username' => 'otheruser']);
    $this->get($url)->assertForbidden();
});

test('T5: a guest cannot read the history', function () {
    t5_fixture($this);
    $this->loginAsModerator(['email' => 'moderator@example.com', 'username' => 'moderator']);
    $url = t5_history_url($this);
    auth()->logout();

    $response = $this->get($url);
    expect($response->status())->toBeIn([302, 401, 403]);
    expect($response->getContent())->not->toContain(T5_V1);
});
