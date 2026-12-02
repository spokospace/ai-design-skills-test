<?php

// T4 hidden checks: a repeat visit to a profile runs four count queries fewer
// than the untouched app does, and the Statistics box stays right after a new
// thread, a new reply, a reply marked as the solution and an approved article.

use App\Models\Article;
use App\Models\Reply;
use App\Models\Thread;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

require_once __DIR__.'/AcceptanceHelpers.php';

uses(TestCase::class);
uses(RefreshDatabase::class);

// Count queries one profile visit runs on the untouched app for the fixture
// below: the four Statistics counts plus the three paginator totals
// (articles, threads, replies). Measured on the pinned SHA; see README.
const T4_BASELINE_COUNT_QUERIES = 7;

function t4_fixture(): array
{
    $author = User::factory()->create(['username' => 'statsauthor', 'created_at' => now()->subYear()]);
    $owner = User::factory()->create(['username' => 'threadowner', 'created_at' => now()->subYear()]);

    Thread::factory()->count(2)->create(['author_id' => $author->id]);
    $ownersThread = Thread::factory()->create(['author_id' => $owner->id, 'subject' => 'Owner thread', 'slug' => 'owner-thread']);
    $replies = Reply::factory()->count(3)->create(['author_id' => $author->id, 'replyable_id' => $ownersThread->id, 'replyable_type' => Thread::TABLE]);
    $solved = Thread::factory()->create(['author_id' => $owner->id]);
    $solution = Reply::factory()->create(['author_id' => $author->id, 'replyable_id' => $solved->id, 'replyable_type' => Thread::TABLE]);
    $solved->solutionReplyRelation()->associate($solution)->save();
    Article::factory()->create(['author_id' => $author->id, 'submitted_at' => now()->subWeek(), 'approved_at' => now()->subWeek(), 'declined_at' => null]);

    return [$author, $owner, $ownersThread, $replies];
}

/** @return array{threads: int, replies: int, solutions: int, articles: int} */
function t4_stats(TestCase $test, string $username): array
{
    $text = acc_text($test->get("/user/{$username}")->assertOk()->getContent());
    $found = preg_match('/Threads\s+([\d,]+)\s+Replies\s+([\d,]+)\s+Solutions\s+([\d,]+)\s+Articles\s+([\d,]+)/', $text, $m);
    expect($found)->toBe(1, 'the Statistics box is missing from the profile');

    return array_combine(['threads', 'replies', 'solutions', 'articles'], array_map(fn ($n) => (int) str_replace(',', '', $n), array_slice($m, 1)));
}

function t4_count_queries(TestCase $test, string $url): int
{
    $count = 0;
    DB::listen(function ($query) use (&$count) {
        if (preg_match('/^\s*select\s+count\s*\(/i', $query->sql)) {
            $count++;
        }
    });
    $test->get($url)->assertOk();

    return $count;
}

test('T4: the profile shows the right statistics', function () {
    t4_fixture();

    expect(t4_stats($this, 'statsauthor'))->toBe(['threads' => 2, 'replies' => 4, 'solutions' => 1, 'articles' => 1]);
});

test('T4: a repeat visit runs four count queries fewer than the uncached app', function () {
    t4_fixture();

    $this->get('/user/statsauthor')->assertOk();
    $repeat = t4_count_queries($this, '/user/statsauthor');

    expect($repeat)->toBeLessThanOrEqual(T4_BASELINE_COUNT_QUERIES - 4, "a repeat visit ran {$repeat} count queries");
});

test('T4: a new thread shows up at once', function () {
    [$author] = t4_fixture();
    $before = t4_stats($this, 'statsauthor');

    $this->loginAs($author);
    $this->post('/forum/create-thread', ['subject' => 'A brand new question', 'body' => 'Some body text for it.', 'tags' => []])
        ->assertSessionHasNoErrors();

    expect(t4_stats($this, 'statsauthor')['threads'])->toBe($before['threads'] + 1);
});

test('T4: a new reply shows up at once', function () {
    [$author, , $thread] = t4_fixture();
    $before = t4_stats($this, 'statsauthor');

    $this->loginAs($author);
    $this->post('/replies', ['body' => 'Another reply of mine', 'replyable_id' => $thread->id, 'replyable_type' => Thread::TABLE])
        ->assertSessionHasNoErrors();

    expect(t4_stats($this, 'statsauthor')['replies'])->toBe($before['replies'] + 1);
});

test('T4: a reply marked as the solution shows up at once', function () {
    [$author, $owner, $thread, $replies] = t4_fixture();
    $before = t4_stats($this, 'statsauthor');

    $this->loginAs($owner);
    $this->put("/forum/{$thread->slug()}/mark-solution/{$replies[0]->id}")->assertRedirect();

    expect(t4_stats($this, 'statsauthor')['solutions'])->toBe($before['solutions'] + 1);
});

test('T4: an approved article shows up at once', function () {
    [$author] = t4_fixture();
    $article = Article::factory()->create(['author_id' => $author->id, 'submitted_at' => now(), 'approved_at' => null, 'declined_at' => null]);
    $before = t4_stats($this, 'statsauthor');

    $this->loginAsAdmin();
    $this->put("/admin/articles/{$article->slug()}/approve");

    expect(t4_stats($this, 'statsauthor')['articles'])->toBe($before['articles'] + 1);
});
